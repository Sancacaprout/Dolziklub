export type InternalNotificationKind = "meme" | "album" | "review" | "draw" | "task" | "comment" | "extra_request" | "badge";
type Presentation = readonly [icon: string, label: string, variant: "music" | "attention" | "community", fallback: string];

const defaults: Record<InternalNotificationKind,Presentation> = {
  meme: ["nouveau_meme_publie","Mème","community","✦"],
  album: ["nouvel_album_attribue","Album","music","♫"],
  review: ["nouvel_avis_bonus_recu","Avis","music","✎"],
  draw: ["nouveau_tirage_disponible","Tirage","music","◎"],
  task: ["nouveau_verdict_attendu","Action à faire","attention","!"],
  comment: ["nouveau_commentaire_sur_ton_meme","Commentaire","community","#"],
  extra_request: ["nouvelle_demande_ecoute_supplementaire","Écoute supplémentaire","music","↗"],
  badge: ["nouveau_badge_debloque","Badge","community","★"],
};

const fallback: Presentation = ["information","Information","community","•"];

export function notificationPresentation(kind: string,title: string) {
  const defaultKind = Object.hasOwn(defaults,kind) ? defaults[kind as InternalNotificationKind] : fallback;
  const text = title.toLocaleLowerCase("fr");
  const [icon,label,variant,glyph] = defaultKind;
  const override = kind === "album" && /globale?|commun/.test(text) ? "nouvel_album_global_a_ecouter"
    : kind === "extra_request" && /album|propos/.test(text) && !/demande/.test(text) ? "album_propose_pour_ton_ecoute_supplementaire"
    : kind === "extra_request" && /verdict/.test(text) ? "nouvel_avis_bonus_recu"
    : kind === "comment" && /répon[ds]/.test(text) ? "reponse_a_ton_commentaire"
    : kind === "badge" && /rétroactif/.test(text) ? "badges_retroactifs_retrouves"
    : kind === "task" && /rappel|dernier jour|mi-parcours/.test(text) ? "rappel_avant_fin_tirage"
    : kind === "task" && /propose|choisis/.test(text) ? "nouveau_tirage_disponible"
    : /résultats? provisoires?.*tribunal|tribunal.*provisoires?/.test(text) ? "resultats_provisoires_tribunal"
    : /résultats?.*tribunal|tribunal.*résultats?/.test(text) ? "resultats_complets_tribunal"
    : /tribunal.*ouvert/.test(text) ? "tribunal_ouvert" : null;
  return { icon: override ?? icon,label,variant,glyph };
}

export const emailPreferencesReveal = "dolziklub:show-notification-email";

export function notificationEmailAction(title: string) {
  if (title === "Ton adresse de notification est prête") return "Gérer mon adresse e-mail";
  if (title === "Vérifie ton adresse de notification") return "Vérifier mon adresse e-mail";
  return "Renseigner mon adresse e-mail";
}

export function notificationHref(value: string) {
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\x00-\x1f]/.test(value)) return "/compte";
  return value;
}
