import { NextResponse } from "next/server";
import { searchDeezerTracks } from "@/lib/deezer-catalog";
import { authenticatedUser, cleanText, consumeSearchQuota, error } from "@/lib/music-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await authenticatedUser(request).catch(() => null);
  if (!user) return error("Connexion requise.", 401);
  const body = await request.json().catch(() => null);
  const title = cleanText(body?.title, 180);
  const artist = cleanText(body?.artist, 160);
  if (!title || !artist) return error("Le morceau et l’artiste sont requis.", 400);
  try {
    if (!await consumeSearchQuota(user.id, "track")) return error("Trop de recherches : réessaie dans quelques minutes.", 429);
    const tracks = await searchDeezerTracks(title, artist);
    const candidates = tracks.map(track => ({
      id: String(track.id),
      title: track.title.trim(),
      artist: track.artist.name.trim(),
      albumTitle: typeof track.album?.title === "string" ? track.album.title.trim() : null,
      coverUrl: track.album?.cover_xl ?? track.album?.cover_big ?? track.album?.cover_medium ?? null,
      deezerUrl: `https://www.deezer.com/track/${track.id}`,
    }));
    return NextResponse.json({ candidates });
  } catch {
    return error("La recherche Deezer est momentanément indisponible. Réessaie dans un instant.", 503);
  }
}
