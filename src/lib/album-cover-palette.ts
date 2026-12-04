import "server-only";
import albumPalettes from "@/data/album-palettes.generated.json";
import { getPublicArtworkPalette } from "./artwork-palette-server";

const localPalettes: Record<string, string[]> = albumPalettes;

export async function albumCoverPalette(cover: string | null) {
  if (!cover) return [];
  if (cover.startsWith("/covers/")) {
    try {
      const file = decodeURIComponent(cover.slice("/covers/".length));
      return Object.hasOwn(localPalettes, file) ? localPalettes[file] : [];
    } catch { return []; }
  }
  return getPublicArtworkPalette(cover, true);
}
