import Link from "next/link";
import type { Metadata } from "next";
import { AlbumExplorer } from "@/components/album-explorer";
import { LiveClubRefresh } from "@/components/live-club-refresh";
import { albums } from "@/data/albums";
import { getSynchronizedAlbums } from "@/lib/live-albums";
import { reservePath } from "@/lib/personal-album-reserve";

export const metadata: Metadata = { title: "Albums | DOL ZIKLUB" };
export const dynamic = "force-dynamic";

export default async function AlbumsPage() {
  const synchronizedAlbums = await getSynchronizedAlbums().catch(() => albums);
  return <main className="page"><LiveClubRefresh /><p className="eyebrow">LA DISCOTHÈQUE</p><h1>Les albums<br/><em>qui traînent ici.</em></h1><p className="page-lede">{synchronizedAlbums.length} albums retrouvés, avec les propositions, écoutes, avis et notes qui ont été archivés. Recherche locale, affichage grille ou liste.</p><p><Link className="button" href={reservePath}>Ma réserve ↗</Link></p><AlbumExplorer albums={synchronizedAlbums} /></main>;
}
