import "server-only";
import { unstable_cache } from "next/cache";
import sharp from "sharp";
import { searchDeezerCatalog } from "@/lib/deezer-catalog";
import { deezerTrackId, type JukeboxTrack } from "@/lib/jukebox";
import { getOptionalSupabaseServerReader } from "@/lib/supabase/server-reader";

type RawTrack = {
  type?: unknown; id?: unknown; title?: unknown; duration?: unknown; isrc?: unknown; release_date?: unknown;
  artist?: { name?: unknown };
  album?: { title?: unknown; cover_big?: unknown; cover_medium?: unknown };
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
  const year = /^(\d{4})-\d\d-\d\d$/.exec(text(raw.release_date))?.[1];
  return { id: raw.id, title, artist, album: text(raw.album?.title) || null,
    duration: typeof raw.duration === "number" && Number.isInteger(raw.duration) && raw.duration > 0 ? raw.duration : null,
    cover: safeMedia(raw.album?.cover_big, true) ?? safeMedia(raw.album?.cover_medium, true),
    preview: raw.readable===false ? null : safeMedia(raw.preview, false), year: Number(year) || null,
    isrc: /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(isrc) ? isrc : null,
  };
}

async function coverPalette(url: string | null) {
  if (!url) return [];
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2200), redirect: "error", cache: "no-store" });
    if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("image/")) return [];
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 700_000) { await reader.cancel(); return []; }
      chunks.push(value);
    }
    const pixels = await sharp(Buffer.concat(chunks), { limitInputPixels: 2_000_000 })
      .resize(20, 20, { fit: "cover" }).toColourspace("srgb").removeAlpha().raw().toBuffer();
    const buckets = new Map<number, { count: number; colors: number[] }>();
    for (let i = 0; i + 2 < pixels.length; i += 3) {
      const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const key = ((rgb[0] >> 5) << 6) | ((rgb[1] >> 5) << 3) | (rgb[2] >> 5);
      const old = buckets.get(key);
      if (old) { old.count++; rgb.forEach((value,j) => old.colors[j] += value); }
      else buckets.set(key, { count: 1, colors: rgb });
    }
    return [...buckets.values()].sort((a,b) => b.count-a.count).slice(0,3)
      .map(({ count, colors }) => "#" + colors.map(value => Math.round(value/count).toString(16).padStart(2,"0")).join(""));
  } catch { return []; }
}

export const resolveJukeboxTrack = unstable_cache(async (id: number) => {
  const response = await fetch(`https://api.deezer.com/track/${id}`, { cache: "no-store", signal: AbortSignal.timeout(4_000), redirect: "error" });
  if (response.status === 404) throw new Error("not_found");
  if (!response.ok) throw new Error("catalog_unavailable");
  const raw = await response.json();
  if (raw?.error?.code === 800) throw new Error("not_found");
  if (raw?.error) throw new Error("catalog_unavailable");
  const result = track(raw);
  if (!result || result.id !== id) throw new Error("not_found");
  return { ...result, palette: await coverPalette(result.cover) };
}, ["jukebox-deezer-track"], { revalidate: 21_600 });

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
