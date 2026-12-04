import "server-only";

import { unstable_cache } from "next/cache";
import { isSameMemberIdentity } from "@/data/members";
import { albumCoverPalette } from "@/lib/album-cover-palette";
import { assistanceAllowsWrites } from "@/lib/admin-assistance";
import { getSynchronizedAlbums } from "@/lib/live-albums";
import { getMemberExtraListeningAlbums } from "@/lib/member-extra-listenings";
import { cleanText } from "@/lib/music-server";
import { deezerAlbumCover, parseAlbumLink, type KnownAlbum, type ReserveAlbum } from "@/lib/personal-album-reserve";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function reserveAccess() {
  const client = await createSupabaseServerClient();
  if (!client) return { status: 503 } as const;
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || user.is_anonymous) return { status: 401 } as const;
  if (!await assistanceAllowsWrites(client)) return { status: 403 } as const;
  const { data: profile, error: profileError } = await client.from("member_profiles")
    .select("id, username").eq("id", user.id).maybeSingle();
  if (profileError) return { status: 503 } as const;
  if (!profile) return { status: 403 } as const;
  return { status: 200, client, owner: user.id, username: String(profile.username) } as const;
}

export async function reserveCatalog(username: string): Promise<KnownAlbum[]> {
  const [catalog, extra] = await Promise.all([getSynchronizedAlbums(), getMemberExtraListeningAlbums(username)]);
  return [...catalog, ...extra.proposed.map(item => item.album)].map(album => {
    const link = parseAlbumLink(album.albumUrl ?? "");
    return {
      id: album.id, title: album.title, artist: album.artist, cover: album.cover,
      release_year: album.releaseYear,
      deezer_id: link?.platform === "deezer" ? link.id : null,
      spotify_id: link?.platform === "spotify" ? link.id : null,
      proposed: isSameMemberIdentity(album.proposedBy, username),
    };
  });
}

export const resolveDeezerReserveAlbum = unstable_cache(async (id: string): Promise<ReserveAlbum | null> => {
  if (!/^[1-9]\d{0,15}$/.test(id)) return null;
  const response = await fetch(`https://api.deezer.com/album/${id}`, {
    redirect: "error", signal: AbortSignal.timeout(4_000), cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("deezer_unavailable");
  const release = await response.json();
  if (release?.error?.code === 800) return null;
  if (release?.error || !release) throw new Error("deezer_unavailable");
  const title = cleanText(release.title, 200);
  const artist = cleanText(release.artist?.name, 150);
  if (String(release.id) !== id || !title || !artist || (release.type && release.type !== "album")) return null;
  const year = typeof release.release_date === "string" && /^\d{4}-/.test(release.release_date)
    ? Number(release.release_date.slice(0, 4)) : null;
  return {
    title, artist, release_year: year && year >= 1000 ? year : null,
    cover: deezerAlbumCover(release.cover_big) ?? deezerAlbumCover(release.cover_xl),
    deezer_id: id, spotify_id: null,
  };
}, ["personal-reserve-deezer-album"], { revalidate: 86400 });

export async function reserveArtwork(album: ReserveAlbum, catalog: KnownAlbum[]) {
  const matching = catalog.filter(item =>
    item.deezer_id && album.deezer_id === item.deezer_id ||
    item.spotify_id && album.spotify_id === item.spotify_id);
  const cover = album.cover ?? (matching.length === 1 ? matching[0].cover : null);
  const palette = await albumCoverPalette(cover);
  return { cover: deezerAlbumCover(cover) ?? (cover?.startsWith("/covers/") ? cover : null), palette };
}
