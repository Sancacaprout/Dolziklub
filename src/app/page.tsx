import Link from "next/link";
import { AlbumCard } from "@/components/album-card";
import { WrappedBanner } from "@/components/wrapped-banner";
import { clubMemberAccess } from "@/lib/club-email/server";
import { wrappedLastRefresh } from "@/lib/wrapped-server";
import { wrappedCalendar, wrappedEnabled, wrappedParisDay } from "@/lib/wrapped-calendar";
import { ClubLiveMetrics } from "@/components/club-live-metrics";
import { HeroVinylGame } from "@/components/hero-vinyl-game";
import { LiveClubRefresh } from "@/components/live-club-refresh";
import { getRecentMemes, RecentMemes } from "@/components/recent-memes";
import { getLatestAlbums } from "@/data/albums";
import { albumIdentityKey } from "@/lib/album-live-sync";
import { getClubSnapshot } from "@/lib/club-snapshot";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [snapshot, recentMemes] = await Promise.all([getClubSnapshot(), getRecentMemes()]);
  const { currentAlbums, members, stats } = snapshot;
  const now=new Date();
  const wrapped=wrappedCalendar(Number(wrappedParisDay(now).slice(0,4)),now);
  const wrappedBanner=wrappedEnabled()&&(wrapped.phase==="countdown"||wrapped.phase==="open")&&await clubMemberAccess().catch(()=>null);
  const wrappedRefreshed=wrappedBanner&&wrapped.phase==="open"?await wrappedLastRefresh(wrapped.edition).catch(()=>null):null;
  const seenAlbums = new Set<string>();
  const recentAlbums = [...currentAlbums, ...getLatestAlbums(18)].filter((album) => {
    const key = albumIdentityKey(album.title, album.artist);
    if (seenAlbums.has(key)) return false;
    seenAlbums.add(key);
    return true;
  });
  const latestAlbums = recentAlbums.slice(0, 6);
  const wallAlbums = recentAlbums.slice(0, 18).map((album) => ({ cover: album.cover, title: album.title }));

  return (
    <main>
      <LiveClubRefresh watchMemes />
      {wrappedBanner&&<WrappedBanner edition={wrapped.edition} serverNow={now.getTime()} opens={Date.parse(wrapped.opens)} ends={Date.parse(wrapped.ends)} refreshed={wrappedRefreshed}/>}
      <section className="hero">
        <p className="stamp">ARCHIVES PRIVÉES · ÉDITION 01</p>
        <h1>DOL<br /><em>ZIKLUB</em><HeroVinylGame wallAlbums={wallAlbums} /></h1>
        <p className="hero__lede">Chaque semaine, quelqu’un propose un album. Quelqu’un d’autre l’écoute et rend son verdict.</p>
        <div className="hero__actions">
          <Link className="button" href="/albums">Explorer les archives</Link>
          <Link className="text-link" href="/hasard">Tirer un disque →</Link>
        </div>
      </section>
      <ClubLiveMetrics
        archivedAlbums={snapshot.archivedAlbums}
        currentAlbums={currentAlbums.length}
        indexedAlbums={snapshot.indexedAlbums}
        reviews={stats.rated}
        average={stats.averageRating}
        members={members.length}
      />
      <section className="section">
        <div className="section-heading">
          <div><p className="eyebrow">Les dernières boîtes ouvertes</p><h2>Archives les plus récentes</h2></div>
          <Link href="/albums">Tout voir →</Link>
        </div>
        <div className="album-grid">{latestAlbums.map((album) => <AlbumCard key={album.id} album={album} />)}</div>
      </section>
      <RecentMemes {...recentMemes} />
      <section className="split-section">
        <div>
          <p className="eyebrow">Le club en chiffres</p>
          <h2>Des données, pas du blabla.</h2>
          <div className="stat-row"><b>{stats.total}</b><span>albums indexés</span></div>
          <div className="stat-row"><b>{stats.rated}</b><span>verdicts enregistrés</span></div>
          <p className="note">Les compteurs incluent automatiquement les tirages publiés.</p>
        </div>
        <div className="member-wall">
          {members.map((member, index) => (
            <Link href={`/membres/${member.slug}`} key={member.slug} className="member-chip">
              <span>{String(index + 1).padStart(2, "0")}</span>{member.displayName}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
