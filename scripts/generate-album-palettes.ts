import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { extractArtworkPalette } from "../src/lib/artwork-palette";

async function generate() {
  const directory = join(process.cwd(), "public", "covers");
  const files = (await readdir(directory, { withFileTypes:true }))
    .filter(file => file.isFile() && /\.(avif|gif|jpe?g|png|webp)$/i.test(file.name))
    .map(file => file.name).sort();
  const palettes: [string, string[]][] = [];
  for (let index = 0; index < files.length; index += 4) {
    const batch = await Promise.all(files.slice(index, index + 4).map(async (file): Promise<[string, string[]]> => {
      const palette = await extractArtworkPalette(join(directory, file), 30_000_000).catch(() => []);
      return [file, palette];
    }));
    palettes.push(...batch);
  }
  const output = join(process.cwd(), "src", "data", "album-palettes.generated.json");
  const previous = await readFile(output, "utf8").catch(() => "");
  const content = JSON.stringify(Object.fromEntries(palettes), null, 2) + "\n";
  if (content !== previous) await writeFile(output, content, "utf8");
}

generate().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
