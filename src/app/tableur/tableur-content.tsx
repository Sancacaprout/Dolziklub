import { AlbumPreviewProvider } from "@/components/album-title-preview";
import { TableurBoard } from "@/components/tableur-board";
import { albums } from "@/data/albums";
import type { AssistanceIdentity } from "@/lib/assistance-context";

export function ClubTableur({ member }: { member?: AssistanceIdentity } = {}) {
  return <main className="page tableur-page"><p className="eyebrow">LES FEUILLES DU CLUB</p><h1>Le tableur,<br/><em>sans quitter le bac.</em></h1><p className="page-lede">L’archive complète du DOL ZIKLUB, les sélections et le quiz du club : chaque feuille a été remise en forme pour être plus simple à parcourir.</p><AlbumPreviewProvider><TableurBoard albums={albums} assistedMember={member ? { id: member.id, username: member.username, displayName: member.name } : undefined} /></AlbumPreviewProvider></main>;
}
