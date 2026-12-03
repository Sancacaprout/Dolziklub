export const emailTypes = {
  draw: ["Nouveau tirage disponible", "À chaque publication d’un tirage auquel tu participes.", "nouveau_tirage_disponible"],
  proposal: ["Proposition d’album attendue", "Quand le club attend une proposition qui ne figure pas déjà dans l’annonce du tirage.", "nouveau_tirage_disponible"],
  album: ["Nouvel album attribué", "Quand un membre te propose un album à écouter.", "nouvel_album_attribue"],
  global: ["Nouvel album global", "Quand l’album commun est publié pour les auditeurs concernés.", "nouvel_album_global_a_ecouter"],
  verdict: ["Verdict attendu", "Quand un avis devient exigible et qu’aucun e-mail d’attribution ne l’annonce.", "nouveau_verdict_attendu"],
  j3: ["Échéance dans 3 jours", "Quand il reste environ trois jours pour accomplir une action.", "rappel_avant_fin_tirage"],
  j1: ["Échéance dans 24 heures", "Quand il reste moins d’une journée pour terminer une action.", "rappel_avant_fin_tirage"],
  late: ["Album ou proposition en retard", "Quand une action reste à faire après l’échéance.", "avertissement"],
  extra_request: ["Nouvelle demande d’écoute supplémentaire", "Quand un membre te demande de choisir un album.", "nouvelle_demande_ecoute_supplementaire"],
  extra_album: ["Album supplémentaire reçu", "Quand le membre sollicité te propose un album.", "album_propose_pour_ton_ecoute_supplementaire"],
  jukebox: ["Nouveau morceau du Jukebox disponible", "Quand un morceau entre en diffusion dans le Jukebox.", "nouvel_album_global_a_ecouter"],
  update: ["Nouvelle mise à jour du site", "Quand l’équipe annonce une mise à jour déjà publiée.", "nouvelle_mise_a_jour_du_site"],
} as const;

export type EmailType = keyof typeof emailTypes;
export const emailKeys = Object.keys(emailTypes) as EmailType[];
export type EmailItem = {
  type: EmailType;
  title?: string;
  artist?: string;
  cover?: string;
  proposer?: string;
  due?: string;
  href: string;
  proposalHref?: string;
  draw?: number;
  task?: string;
};
export const emailPreferencesPath = "/compte#notifications-email";
export const iconPath = (icon: string) => `/notifications/${icon}.png`;
