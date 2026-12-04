import sharp from "sharp";
import { dominantJukeboxColors } from "./jukebox-appearance";

export async function extractArtworkPalette(image: Buffer | string, limitInputPixels = 2_000_000) {
  const pixels = await sharp(image, { limitInputPixels })
    .resize(96, 96, { fit:"fill" }).toColourspace("srgb").removeAlpha().raw().toBuffer();
  return dominantJukeboxColors(pixels);
}
