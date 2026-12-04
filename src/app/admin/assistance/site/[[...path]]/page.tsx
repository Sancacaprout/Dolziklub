import { notFound, redirect } from "next/navigation";
import { assistanceBase } from "@/lib/assistance-routing";
import { getAssistanceContext } from "@/lib/assistance-context";
import { getAlbum } from "@/data/albums";
import { ClubHome } from "@/app/home-content";
import AlbumsPage from "@/app/albums/page";
import AlbumPage from "@/app/albums/[slug]/page";
import MembersPage from "@/app/membres/page";
import MemberPage from "@/app/membres/[slug]/page";
import MemberProfileLayout from "@/app/membres/[slug]/layout";
import { ClubTableur } from "@/app/tableur/tableur-content";
import TableurLayout from "@/app/tableur/layout";
import RankingsPage from "@/app/classements/page";
import RandomPage from "@/app/hasard/page";
import UpdatesPage from "@/app/mises-a-jour/page";
import Link from "@/components/club-link";

export const dynamic = "force-dynamic";
const liveSlug = /^live-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

export default async function AssistedPage({ params, searchParams }: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ retour?: string | string[] }>;
}) {
  const context = await getAssistanceContext();
  if (!context) redirect("/admin?assistance=unavailable");
  const [section, slug, ...rest] = (await params).path ?? [];
  if (rest.length) notFound();
  if (!section) return <ClubHome readOnly />;
  if (section === "tableur" && !slug) return <TableurLayout><ClubTableur member={context.target} /></TableurLayout>;
  if (section === "albums" && !slug) return <AlbumsPage />;
  if (section === "albums" && slug) {
    if (!getAlbum(slug)) {
      const match = liveSlug.exec(slug);
      const entries = match ? await context.read("entries") : null;
      if (!Array.isArray(entries) || !entries.some(entry => entry.id === match?.[1] && entry.album_title && entry.album_artist)) notFound();
    }
    return <AlbumPage params={Promise.resolve({ slug })} searchParams={searchParams} />;
  }
  if ((section === "profil" && !slug) || (section === "membres" && slug)) {
    return <MemberProfileLayout><MemberPage params={Promise.resolve({ slug: slug ?? context.target.username })} searchParams={Promise.resolve({})} /></MemberProfileLayout>;
  }
  if (section === "membres") return <MembersPage />;
  if (section === "classements" && !slug) return <RankingsPage />;
  if (section === "hasard" && !slug) return <RandomPage />;
  if (section === "mises-a-jour" && !slug) return <UpdatesPage />;

  return <main className="page"><h1>Section indisponible</h1>
    <p>Cette section ne peut pas être ouverte pendant l’assistance en lecture seule.</p>
    <Link className="button" href={assistanceBase}>Retour à l’accueil</Link>
  </main>;
}
