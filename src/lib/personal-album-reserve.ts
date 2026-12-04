import { deezerName } from "@/lib/deezer-catalog";

export const reservePath = "/albums/reserve";
export const priorities = { low: "Basse", normal: "Normale", high: "Haute" } as const;
export type ReservePriority = keyof typeof priorities;
export type ReserveStatus = "present" | "proposed" | "new" | "unknown";

export type ReserveAlbum = {
  title: string;
  artist: string;
  release_year: number | null;
  cover: string | null;
  deezer_id: string | null;
  spotify_id: string | null;
};

export type ReserveEntry = ReserveAlbum & {
  id: string;
  canonical_id: string | null;
  palette: string[];
  priority: ReservePriority;
  note: string;
  status: ReserveStatus;
};

export type KnownAlbum = ReserveAlbum & { id: string; proposed: boolean };

export function parseAlbumLink(input: string) {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    const deezer = /^(?:www\.)?deezer\.com$/.test(url.hostname)
      && /^\/(?:[a-z]{2}\/)?album\/([1-9]\d{0,15})\/?$/.exec(url.pathname);
    if (deezer) return { platform: "deezer", id: deezer[1] } as const;
    const spotify = url.hostname === "open.spotify.com"
      && /^\/(?:intl-[a-z]{2}\/)?album\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname);
    return spotify ? { platform: "spotify", id: spotify[1] } as const : null;
  } catch {
    return null;
  }
}

export function deezerAlbumCover(input: unknown) {
  if (typeof input !== "string" || input.length > 1200) return null;
  try {
    const url = new URL(input);
    return url.origin === "https://cdn-images.dzcdn.net" && !url.username && !url.password
      && url.pathname.startsWith("/images/cover/") ? url.href : null;
  } catch {
    return null;
  }
}

export function reserveMatch(album: ReserveAlbum, catalog: KnownAlbum[], knownId?: string | null) {
  const title = deezerName(album.title);
  const artist = deezerName(album.artist);
  const named = title && artist
    ? catalog.filter(item => title === deezerName(item.title) && artist === deezerName(item.artist))
    : [];
  const exact = catalog.filter(item =>
    item.id === knownId ||
    (album.deezer_id && album.deezer_id === item.deezer_id) ||
    (album.spotify_id && album.spotify_id === item.spotify_id));
  const comparable = named.filter(item =>
    !(album.deezer_id && item.deezer_id && album.deezer_id !== item.deezer_id) &&
    !(album.spotify_id && item.spotify_id && album.spotify_id !== item.spotify_id));
  const sameEdition = comparable.filter(item =>
    !(album.release_year && item.release_year && album.release_year !== item.release_year) &&
    ((album.cover && album.cover === item.cover) ||
    (album.release_year && album.release_year === item.release_year)));
  const matches = exact.length ? exact : sameEdition;
  const status: ReserveStatus = matches.some(item => item.proposed) && (exact.length > 0 || matches.length === 1)
    ? "proposed" : matches.length === 1 || exact.length > 0 ? "present"
    : comparable.length ? "unknown" : "new";
  // A matched work may exist in several editions. Only a verified ID can
  // become a unique canonical key that would prevent saving a second edition.
  return { status, canonical: exact.length === 1 ? exact[0].id : null };
}

export function moveReserveEntry<T extends { id: string }>(entries: T[], from: string, to: string) {
  const start = entries.findIndex(entry => entry.id === from);
  const end = entries.findIndex(entry => entry.id === to);
  if (start < 0 || end < 0 || start === end) return entries;
  const ordered = [...entries];
  const [picked] = ordered.splice(start, 1);
  ordered.splice(end, 0, picked);
  return ordered;
}
