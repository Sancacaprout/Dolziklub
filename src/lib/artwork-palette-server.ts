import "server-only";
import { unstable_cache } from "next/cache";
import { extractArtworkPalette } from "./artwork-palette";

function publicArtwork(value: string) {
  if (value.length > 2000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    switch (url.hostname) {
      case "cdn-images.dzcdn.net":
      case "i.ytimg.com":
        return url.href;
      case "kcizszuvrtnlxgikgfdx.supabase.co":
        return url.pathname.startsWith("/storage/v1/object/public/album-covers/") ? url.href : null;
      default:
        return null;
    }
  } catch { return null; }
}

const cachedCoverPalette = unstable_cache(async (url: string, large: boolean) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(2200), redirect:"error", cache:"no-store" });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("image/")) {
    throw new Error("cover_unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const maxBytes = large ? 5_000_000 : 700_000;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new Error("cover_too_large");
    }
    chunks.push(value);
  }
  return extractArtworkPalette(Buffer.concat(chunks), large ? 20_000_000 : 2_000_000);
}, ["jukebox-cover-palette-v3"], { revalidate:604_800 });

export function getPublicArtworkPalette(value: string, allowLarge = false) {
  const url = publicArtwork(value);
  return url ? cachedCoverPalette(url, allowLarge && new URL(url).hostname !== "cdn-images.dzcdn.net")
    .catch(() => []) : Promise.resolve([]);
}
