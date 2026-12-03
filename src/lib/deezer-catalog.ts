const catalogOrigin = "https://api.deezer.com";
type SearchType = "album" | "artist" | "track";

export async function searchDeezerCatalog<T>(type: SearchType, query: string, limit: number, request = fetch): Promise<T[]> {
  const url = new URL(`/search/${type}`, catalogOrigin);
  url.search = new URLSearchParams({ q: query, limit: String(limit) }).toString();
  let response: Response;
  try {
    response = await request(url, { cache: "no-store", signal: AbortSignal.timeout(4_000) });
  } catch {
    throw new Error("deezer_network_unavailable");
  }
  if (!response.ok) throw new Error(`deezer_api_http_${response.status}`);

  const payload = await response.json().catch(() => null);
  if (Number.isInteger(payload?.error?.code)) throw new Error(`deezer_api_error_${payload.error.code}`);
  if (!payload || payload.error || !Array.isArray(payload.data)) throw new Error("deezer_invalid_catalog_response");
  return payload.data.filter((item: unknown) => item && typeof item === "object" && !Array.isArray(item)) as T[];
}

export function deezerAlbumTerms(title: string, artist: string) {
  if (artist.trim()) return { title: title.trim(), artist: artist.trim() };
  const [, lead, rest] = title.trim().match(/^(.+?)\s+[-–—]\s+(.+)$/) ?? [];
  return lead && rest ? { title: rest.trim(), artist: lead.trim() } : { title: title.trim(), artist: "" };
}

export function deezerName(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/[’‘'`]/g, "").replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/\b(?:ft|featuring)\b/g, "feat");
}

export async function searchDeezerWithFallback<T, Result>(
  type: "album" | "track",
  title: string,
  artist: string,
  limit: number,
  select: (items: T[], simple: boolean) => Result[],
  request = fetch,
  album = "",
) {
  // Quotes delimit the advanced query. Apostrophes and accents stay in the terms.
  const quoted = (value: string) => value.replace(/["\\]/g, " ").trim();
  const advanced = [
    artist && `artist:"${quoted(artist)}"`,
    title && `${type}:"${quoted(title)}"`,
    album && `album:"${quoted(album)}"`,
  ].filter(Boolean).join(" ");
  const exact = select(await searchDeezerCatalog<T>(type, advanced, limit, request), false);
  if (exact.length) return exact;
  const simple = (type === "album" ? [artist, title] : [title, artist, album]).filter(Boolean).join(" ");
  return select(await searchDeezerCatalog<T>(type, simple, limit, request), true);
}

export type DeezerTrack = {
  id: number;
  title: string;
  artist: { name: string };
  album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
  preview?: string;
};

export function searchDeezerTracks(title: string, artist: string, album = "", request = fetch) {
  const expectedTitle = deezerName(title);
  const expectedArtist = deezerName(artist);
  const expectedAlbum = deezerName(album);
  if (!expectedTitle || !expectedArtist || (album && !expectedAlbum)) return Promise.resolve([]);
  return searchDeezerWithFallback<DeezerTrack, DeezerTrack>("track", title, artist, 8, items =>
    items.filter(item =>
      Number.isSafeInteger(item.id) && item.id > 0 &&
      typeof item.title === "string" && deezerName(item.title) === expectedTitle &&
      typeof item.artist?.name === "string" && deezerName(item.artist.name) === expectedArtist &&
      (!expectedAlbum || (typeof item.album?.title === "string" && deezerName(item.album.title) === expectedAlbum)),
    ), request, album);
}
