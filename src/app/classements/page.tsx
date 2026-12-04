import { RatingValue } from "@/components/rating-display";
import { AlbumContextLink } from "@/components/album-context-link";
import type { Album } from "@/types/album";
import Image from "next/image";
import { ClubLiveMetrics } from "@/components/club-live-metrics";
import { LiveClubRefresh } from "@/components/live-club-refresh";
import { RankingsBoard, type RankingMember } from "@/components/rankings-board";
import { getClubSnapshot } from "@/lib/club-snapshot";
import { getClubStats } from "@/lib/statistics";
import { distinctRankingCatalog, memberRankingSample } from "@/lib/ranking-samples";

export const dynamic = "force-dynamic";

export default async function RankingsPage() {
  const snapshot = await getClubSnapshot();
  const { albums, currentAlbums, members } = snapshot;
  const catalog = distinctRankingCatalog(albums);
  const stats = getClubStats(catalog);
  const topAlbums = catalog
    .filter((album) => album.rating !== null && Number.isFinite(album.rating) && album.rating >= 0 && album.rating <= 5)
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.title.localeCompare(b.title, "fr"))
    .slice(0, 20);
  const styles = stats.styles.map((style) => {
    const styleKey = style.name.trim().toLocaleLowerCase("fr");
    const styleAlbums = catalog
      .filter((album) => album.genres.some((genre) => genre.trim().toLocaleLowerCase("fr") === styleKey))
      .sort((first, second) => (second.archiveNumber ?? 0) - (first.archiveNumber ?? 0) || first.title.localeCompare(second.title, "fr"));

    return {
      ...style,
      albums: styleAlbums.map((album) => ({ slug: album.slug, title: album.title, artist: album.artist, cover: album.cover })),
    };
  });
  const rankingMembers: RankingMember[] = members.map((member) => ({
    slug: member.slug,
    displayName: member.displayName,
    ...memberRankingSample(albums, member.slug),
  }));

  return (
    <main className="page ranking-page">
      <LiveClubRefresh />
      <p className="eyebrow">TABLEAU D’HONNEUR · ARCHIVE VIVANTE</p>
      <h1>Les chiffres<br /><em>ont du goût.</em></h1>
      <p className="page-lede">Le palmarès du club : les disques qui ont marqué, les oreilles les plus enthousiastes et celles qui font circuler les meilleures trouvailles.</p>
      <ClubLiveMetrics
        variant="poster"
        archivedAlbums={snapshot.archivedAlbums}
        currentAlbums={currentAlbums.length}
        indexedAlbums={snapshot.indexedAlbums}
        reviews={stats.rated}
        average={stats.averageRating}
        members={members.length}
      />
      <section className="ranking-albums" aria-labelledby="album-ranking-title">
        <div className="ranking-albums__heading">
          <div><p className="eyebrow">LE TOP DU CATALOGUE</p><h2 id="album-ranking-title">Les disques<br /><em>qui restent.</em></h2></div>
          <p>À égalité, l’ordre alphabétique tranche. Les notes sont sur cinq.</p>
        </div>
        <AlbumRanks albums={topAlbums.slice(0, 5)} start={1} />
        {topAlbums.length > 5 && <details className="ranking-albums__more">
          <summary><span>Voir la suite jusqu’au rang {topAlbums.length}</span></summary>
          <AlbumRanks albums={topAlbums.slice(5)} start={6} />
        </details>}
      </section>
      <RankingsBoard
        members={rankingMembers}
        verdictSlots={stats.verdictSlots}
        pendingAlbums={stats.pending}
        archiveRated={stats.rated}
        completionRate={stats.completionRate}
        currentAlbums={currentAlbums.length}
        distribution={stats.distribution}
        styles={styles}
      />
    </main>
  );
}

function AlbumRanks({ albums, start }: { albums: Album[]; start: number }) {
  return <ol start={start}>
    {albums.map((album, index) => (
      <li key={album.id}>
        <span>{String(start + index).padStart(2, "0")}</span>
        <AlbumContextLink href={`/albums/${album.slug}`} className="ranked-album-link" returnAnchor="album-ranking-title">
          {album.cover && <Image src={album.cover} alt="" width={46} height={46} unoptimized />}
          <span><b>{album.title}</b><small>{album.artist} · proposé par {album.proposedBy ?? "le club"}</small></span>
        </AlbumContextLink>
        <strong><RatingValue rating={album.rating}>{album.rating?.toFixed(1)}<small>/ 5</small></RatingValue></strong>
      </li>
    ))}
  </ol>;
}
