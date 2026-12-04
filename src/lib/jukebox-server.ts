import "server-only";
import { unstable_cache } from "next/cache";
import sharp from "sharp";
import { searchDeezerCatalog } from "@/lib/deezer-catalog";
import { deezerReleaseYear, dominantJukeboxColors, jukeboxDisc } from "@/lib/jukebox-appearance";
import { deezerTrackId, type JukeboxTrack } from "@/lib/jukebox";
import { getOptionalSupabaseServerReader } from "@/lib/supabase/server-reader";

type RawTrack = {
  type?: unknown; id?: unknown; title?: unknown; duration?: unknown; isrc?: unknown; release_date?: unknown;
  artist?: { name?: unknown };
  album?: { id?: unknown; title?: unknown; release_date?: unknown; cover_big?: unknown; cover_medium?: unknown };
  preview?: unknown; readable?: unknown;
};
const text = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 300) : "";

function safeMedia(value: unknown, cover: boolean) {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (cover ? url.hostname !== "cdn-images.dzcdn.net" : !url.hostname.endsWith(".dzcdn.net")) return null;
    return url.href;
  } catch { return null; }
}

function track(raw: RawTrack | null): JukeboxTrack | null {
  if (!raw || raw.type !== "track" || typeof raw.id !== "number" || !Number.isSafeInteger(raw.id) || raw.id < 1) return null;
  const title = text(raw.title);
  const artist = text(raw.artist?.name);
  if (!title || !artist) return null;
  const isrc = text(raw.isrc).toUpperCase();
  const year = deezerReleaseYear(raw.release_date) ?? deezerReleaseYear(raw.album?.release_date);
  return { id: raw.id, title, artist, album: text(raw.album?.title) || null,
    duration: typeof raw.duration === "number" && Number.isInteger(raw.duration) && raw.duration > 0 ? raw.duration : null,
    cover: safeMedia(raw.album?.cover_big, true) ?? safeMedia(raw.album?.cover_medium, true),
    preview: raw.readable===false ? null : safeMedia(raw.preview, false), year,
    isrc: /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(isrc) ? isrc : null,
  };
}

const cachedCoverPalette = unstable_cache(async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(2200), redirect: "error", cache: "no-store" });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("image/")) {
    throw new Error("cover_unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 700_000) {
      await reader.cancel();
      throw new Error("cover_too_large");
    }
    chunks.push(value);
  }
  const pixels = await sharp(Buffer.concat(chunks), { limitInputPixels: 2_000_000 })
    .resize(96, 96, { fit:"fill" }).toColourspace("srgb").removeAlpha().raw().toBuffer();
  return dominantJukeboxColors(pixels);
}, ["jukebox-cover-palette-v3"], { revalidate:604_800 });

function coverPalette(value: string | null) {
  const url = safeMedia(value, true);
  return url ? cachedCoverPalette(url).catch(() => []) : Promise.resolve([]);
}

const albumYear = unstable_cache(async (id: number) => {
  const response = await fetch(`https://api.deezer.com/album/${id}`, {
    cache:"no-store", signal:AbortSignal.timeout(2500), redirect:"error",
  });
  if (!response.ok) throw new Error("album_unavailable");
  const raw = await response.json();
  if (raw?.error || raw?.type !== "album" || raw?.id !== id) return null;
  return deezerReleaseYear(raw.release_date);
}, ["jukebox-deezer-album-year"], { revalidate:604_800 });

const appearanceVersion = 3;

async function fetchDeezerTrack(id: number) {
  const response = await fetch(`https://api.deezer.com/track/${id}`, { cache: "no-store", signal: AbortSignal.timeout(4_000), redirect: "error" });
  if (response.status === 404) throw new Error("not_found");
  if (!response.ok) throw new Error("catalog_unavailable");
  const raw: RawTrack & { error?: { code?: number } } = await response.json();
  if (raw?.error?.code === 800) throw new Error("not_found");
  if (raw?.error) throw new Error("catalog_unavailable");
  if (raw?.type !== "track" || raw.id !== id) throw new Error("not_found");
  return raw;
}

// Excerpt URLs can change independently of the cover and other saved track metadata.
export const refreshJukeboxPreview = unstable_cache(async (id: number) => {
  const raw = await fetchDeezerTrack(id);
  if (raw.readable === false) return { preview:null, reason:"restricted" };
  const preview = safeMedia(raw.preview, false);
  return { preview, reason:preview ? null : "missing" };
}, ["jukebox-deezer-preview"], { revalidate:120 });

export const resolveJukeboxTrack = unstable_cache(async (id: number) => {
  const raw = await fetchDeezerTrack(id);
  const result = track(raw);
  if (!result) throw new Error("not_found");
  const albumId = raw.album?.id;
  const [palette,sourceYear] = await Promise.all([
    coverPalette(result.cover),
    !result.year && typeof albumId === "number" && Number.isSafeInteger(albumId) && albumId > 0
      ? albumYear(albumId).catch(() => null) : Promise.resolve(null),
  ]);
  return { ...result, year:result.year ?? sourceYear, palette, appearanceVersion };
}, ["jukebox-deezer-track-v3"], { revalidate:21_600 });

export async function enrichJukeboxAppearance(track: JukeboxTrack) {
  if (track.appearanceVersion === appearanceVersion) return track;
  const [palette,metadata] = await Promise.all([
    coverPalette(track.cover),
    jukeboxDisc(track.year) ? null : resolveJukeboxTrack(track.id).catch(() => null),
  ]);
  return {
    ...track, appearanceVersion, palette,
    year:jukeboxDisc(track.year) ? track.year : metadata?.year ?? null,
  };
}

export const lookupJukeboxTracks = unstable_cache(async (query: string) => {
  const items = await searchDeezerCatalog<RawTrack>("track", query, 8);
  return items.flatMap(item => {
    const result = track(item);
    return result ? [{ ...result, preview: null }] : [];
  });
}, ["jukebox-deezer-search"], { revalidate: 900 });

export async function resolveJukeboxLink(raw: string) {
  const known = deezerTrackId(raw);
  if (known) return known;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  for (let redirects = 0; redirects < 2; redirects++) {
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hostname !== "link.deezer.com" ||
        !/^\/s\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) return null;
    const response = await fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(2500), cache: "no-store" });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return null;
    url = new URL(location,url);
    const id = deezerTrackId(url.href);
    if (id) return id;
  }
  return null;
}

export function jukeboxAvatarBase() {
  const reader = getOptionalSupabaseServerReader();
  if (!reader) return "";
  return reader.storage.from("member-avatars").getPublicUrl("").data.publicUrl;
}
