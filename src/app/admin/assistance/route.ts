import { type NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin-access";
import { assistanceCookie, assistanceCookieOptions, assistanceHash, isAssistanceSameOrigin } from "@/lib/admin-assistance";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { extraListeningStatusLabels, type ExtraListeningStatus } from "@/lib/extra-listenings";
import { defaultProfileTheme, profileThemes } from "@/lib/profile-themes";

export const dynamic = "force-dynamic";

type Snapshot = {
  name: string;
  username: string;
  expiresAt: string;
  profile: { bio: string | null; theme: string; updatedAt: string; hasAvatar: boolean } | null;
  wheely: boolean;
  badges: { slot: number; name: string | null }[];
  unread: number;
  drawTasks: { draw: number; title: string | null; artist: string | null; kind: "proposal" | "review"; complete: boolean }[];
  reviews: { draw: number | null; title: string | null; artist: string | null; rating: number | null; updatedAt: string | null }[];
};

type ExtraListening = {
  number: number;
  title: string | null;
  artist: string | null;
  status: ExtraListeningStatus;
  side: "requested" | "proposing";
  rating: number | null;
};

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};
const localDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });
const formatDate = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? localDate.format(new Date(value)) : "Non disponible";
const html = (value: string | number) => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
const exit = '<form action="/admin/assistance" method="post"><button type="submit">Quitter le mode assistance</button></form>';
const albumName = (title: string | null, artist: string | null) =>
  title && artist ? `${title} — ${artist}` : (title || "Album non renseigné");

function renderPage(content: string, status = 200) {
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Assistance — DOL ZIKLUB</title><link rel="stylesheet" href="/admin-assistance.css"></head><body>${content}</body></html>`, { headers, status });
}

function backToAdmin(request: Request, unavailable = false, clear = true) {
  const response = NextResponse.redirect(new URL(unavailable ? "/admin?assistance=unavailable" : "/admin", request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  if (clear) response.cookies.set(assistanceCookie, "", { ...assistanceCookieOptions, maxAge: 0 });
  return response;
}

function failure(message: string, status: number) {
  return renderPage(`<main><h1>Mode assistance</h1><p role="alert">${html(message)}</p>${exit}</main>`, status);
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(assistanceCookie)?.value;
  const hash = assistanceHash(token);
  if (!hash) return backToAdmin(request, true, Boolean(token));
  const access = await getAdminAccess({ allowAssistance: true });
  if (access.status === "unavailable") return failure("La vérification de la session est indisponible. Réessaie en rechargeant cette page.", 503);
  if (access.status !== "admin") return backToAdmin(request, true);
  const [{ data, error }, { data: extra, error: extraError }] = await Promise.all([
    access.client.rpc("member_assistance_read", { p_token_hash: hash }),
    access.client.rpc("member_assistance_extra", { p_token_hash: hash }),
  ]);
  if (error || extraError) return failure("Le diagnostic est temporairement indisponible. Recharge la page pour réessayer.", 503);
  if (!data) return backToAdmin(request, true);
  const snapshot = data as Snapshot;
  const { profile } = snapshot;
  const theme = profileThemes.find(item => item.id === profile?.theme) ??
    profileThemes.find(item => item.id === defaultProfileTheme);
  const extraListenings = (extra ?? []) as ExtraListening[];
  const swatches = theme ? `<svg class="theme-swatches" aria-hidden="true" width="72" height="24" viewBox="0 0 72 24">${theme.previewColors.map((color, index) => `<rect x="${index * 24}" y="0" width="24" height="24" fill="${html(color)}"/>`).join("")}</svg>` : "";

  return renderPage(`<header class="assistance-banner"><div><strong>MODE ASSISTANCE — LECTURE SEULE</strong><p>Compte de ${html(snapshot.name)} · <span>@${html(snapshot.username)}</span></p></div>${exit}</header>
    <main><h1>Compte de ${html(snapshot.name)}</h1><p>Session valable jusqu’au ${html(formatDate(snapshot.expiresAt))}, heure de Paris. Les écritures sont suspendues pour cette connexion jusqu’à la fermeture de l’assistance.</p>
    <nav aria-label="Sections de la consultation"><a href="#profile">Profil</a><a href="#badges">Badges</a><a href="#assignments">Tirages</a><a href="#reviews">Historique</a><a href="#extra">Écoutes supplémentaires</a></nav>
    <div class="assistance-grid">
      <section aria-labelledby="profile"><h2 id="profile">Profil et thème</h2>${profile ? `<dl><dt>Thème enregistré</dt><dd>${swatches} ${html(theme?.name ?? "Non renseigné")}</dd><dt>Avatar</dt><dd>${profile.hasAvatar ? "Configuré" : "Absent"}</dd><dt>Dernière modification</dt><dd>${html(formatDate(profile.updatedAt))}</dd><dt>Biographie publique</dt><dd>${html(profile.bio || "Non renseignée")}</dd></dl>` : "<p>Fiche publique indisponible.</p>"}</section>
      <section aria-labelledby="badges"><h2 id="badges">Badges et notifications</h2><p>Thème Wheely ${snapshot.wheely ? "débloqué" : "verrouillé"}</p><p>${html(snapshot.unread)} notification(s) non lue(s)</p><ul>${[1,2,3].map(slot => `<li>Emplacement ${slot} · ${html(snapshot.badges.find(badge => badge.slot === slot)?.name ?? "Libre")}</li>`).join("")}</ul></section>
      <section aria-labelledby="assignments"><h2 id="assignments">Tirages en cours</h2>${snapshot.drawTasks.length ? `<ul>${snapshot.drawTasks.map(task => `<li><strong>Tirage n° ${html(task.draw)} · ${task.kind === "proposal" ? "Proposition" : "Verdict"}</strong><br>${html(albumName(task.title, task.artist))} · ${task.complete ? "Enregistré" : "Attendu"}</li>`).join("")}</ul>` : "<p>Aucune action pour les tirages en cours.</p>"}</section>
      <section aria-labelledby="reviews"><h2 id="reviews">Derniers verdicts officiels</h2>${snapshot.reviews.length ? `<ul>${snapshot.reviews.map(review => `<li><strong>${html(albumName(review.title, review.artist))}</strong><br>${review.draw === null ? "" : `Tirage n° ${html(review.draw)} · `}${review.rating === null ? "Note absente" : `${html(review.rating)}/5`} · ${html(formatDate(review.updatedAt))}</li>`).join("")}</ul>` : "<p>Aucun verdict récent.</p>"}</section>
      <section aria-labelledby="extra"><h2 id="extra">Écoutes supplémentaires</h2>${extraListenings.length ? `<ul>${extraListenings.map(item => `<li><strong>${html(albumName(item.title, item.artist))}</strong><br>Tirage n° ${html(item.number)} · ${item.side === "requested" ? "Demande du membre" : "Proposition du membre"} · ${html(extraListeningStatusLabels[item.status])}${item.rating === null ? "" : ` · ${html(item.rating)}/5`}</li>`).join("")}</ul>` : "<p>Aucune écoute supplémentaire.</p>"}</section>
    </div></main>`);
}

export async function POST(request: Request) {
  if (!isAssistanceSameOrigin(request)) return failure("Requête refusée.", 403);
  try {
    const client = await createSupabaseServerClient();
    if (!client) return failure("La session ne peut pas être fermée pour le moment. Réessaie.", 503);
    const { data, error } = await client.auth.getUser();
    if (error && ![400,401,403].includes(error.status ?? 0) && error.name !== "AuthSessionMissingError") {
      return failure("La session ne peut pas être fermée pour le moment. Réessaie.", 503);
    }
    if (data.user) {
      const { error: closeError } = await client.rpc("member_assistance_end");
      if (closeError) return failure("La session ne peut pas être fermée pour le moment. Réessaie.", 503);
    }
    return backToAdmin(request);
  } catch {
    return failure("La session ne peut pas être fermée pour le moment. Réessaie.", 503);
  }
}
