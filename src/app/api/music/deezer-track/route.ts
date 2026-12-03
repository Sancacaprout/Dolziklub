import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { searchDeezerTracks } from "@/lib/deezer-catalog";

const clean = (value: string | null, length: number) => value?.trim().slice(0, length) ?? "";
const notFound = "deezer_track_not_found";

const findTrack = unstable_cache(async (title: string, artist: string, album: string) => {
  const [match] = await searchDeezerTracks(title, artist, album);
  if (!match) throw new Error(notFound);

  return {
    id: match.id,
    title: match.title,
    artist: match.artist.name,
    album: match.album?.title ?? null,
    preview: typeof match.preview === "string" && match.preview.startsWith("https://") ? match.preview : null,
    url: `https://www.deezer.com/track/${match.id}`,
  };
}, ["deezer-validated-track"], { revalidate: 86_400 });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const title = clean(params.get("title"), 160);
  const artist = clean(params.get("artist"), 140);
  const album = clean(params.get("album"), 160);
  if (!title || !artist) return NextResponse.json({ error: "Le morceau et l’artiste sont requis." }, { status: 400 });

  try {
    return NextResponse.json({ track: await findTrack(title, artist, album) });
  } catch (reason) {
    if (reason instanceof Error && reason.message === notFound) {
      return NextResponse.json({ error: "Aucun morceau Deezer correspondant n’a été trouvé." }, { status: 404 });
    }
    return NextResponse.json({ error: "La recherche Deezer est momentanément indisponible. Réessaie dans un instant." }, { status: 503 });
  }
}
