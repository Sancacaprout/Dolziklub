import { emailPreferencesPath, emailTypes, iconPath, type EmailItem } from "./catalog";

export const clubSite = "https://dolziklub.vercel.app";
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "full", timeStyle: "short", timeZone: "Europe/Paris",
});

function siteLink(path: string) {
  try {
    const url = new URL(path, clubSite);
    return url.origin === clubSite ? url.href : clubSite;
  } catch { return clubSite; }
}

function itemCopy(item: EmailItem, now: number) {
  const album = item.title && item.artist ? `« ${item.title} » de ${item.artist}` : item.title;
  const due = item.due ? new Date(item.due) : null;
  const remaining = due ? due.getTime() - now : 0;
  const timing = due && Number.isFinite(due.getTime())
    ? `Échéance le ${dateFormat.format(due)} (heure de Paris).${remaining > 0 ? ` Il reste environ ${Math.ceil(remaining / 3_600_000)} h.` : ""}` : "";
  const copy = {
    draw: `Le tirage n° ${item.draw} est publié.${item.proposalHref ? " Tu as aussi un album à proposer." : ""}`,
    proposal: "Le club attend ta proposition pour ce tirage.",
    album: `Tu dois écouter ${album || "un nouvel album"}${item.proposer ? `, proposé par ${item.proposer}` : ""}, puis publier ton avis.`,
    global: `L’album commun est disponible : ${album || "écoute-le"}, puis publie ton avis.`,
    verdict: `Ton avis est attendu${album ? ` sur ${album}` : ""}.`,
    j3: `${item.task || "Une action"} est encore à faire.`,
    j1: `${item.task || "Une action"} est encore à faire aujourd’hui.`,
    late: `${item.task || "Une action"} est toujours attendue après son échéance.`,
    extra_request: `${item.proposer || "Un membre du club"} te demande de choisir un album pour une écoute supplémentaire.`,
    extra_album: `${item.proposer || "Le membre sollicité"} t’a proposé ${album || "un album"} pour ton écoute supplémentaire.`,
    jukebox: `Découvre ${album || "le nouveau morceau"}${item.proposer ? `, proposé par ${item.proposer}` : ""} dans le Jukebox.`,
    update: item.title ? `La mise à jour « ${item.title} » est disponible sur le site.` : "Une mise à jour du site vient d’être annoncée.",
  }[item.type];
  return [copy, timing].filter(Boolean).join(" ");
}

export type MailContent = { subject: string; htmlContent: string; textContent: string };

function frame(subject: string, intro: string, content: string, plain: string, security = false): MailContent {
  const settings = siteLink(emailPreferencesPath);
  const clubLogo = siteLink("/notifications/dol-ziklub-logo.png");
  return {
    subject,
    htmlContent: `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;background:#f5f1e8;color:#152332;font:16px Arial,sans-serif"><span style="display:none;max-height:0;overflow:hidden">${escapeHtml(subject)} · DOL ZIKLUB</span><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border:1px solid #173c59"><tr><td style="background:#173c59;color:#fff;padding:20px 24px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle" style="padding-right:12px"><img src="${clubLogo}" width="36" height="36" alt="" style="display:block;border:0"></td><td valign="middle" style="color:#fff;font:700 24px Arial,sans-serif">DOL ZIKLUB</td></tr></table></td></tr><tr><td style="padding:24px;line-height:1.5"><h1 style="font-size:24px;margin:0 0 16px">${escapeHtml(subject)}</h1><p>${escapeHtml(intro)}</p>${content}</td></tr>${security ? "" : `<tr><td style="padding:18px 24px;background:#f5f1e8;font-size:14px"><a style="color:#173c59" href="${settings}">Préférences et retrait des e-mails</a></td></tr>`}</table></td></tr></table></body></html>`,
    textContent: `DOL ZIKLUB\n${subject}\n\n${intro}\n\n${plain}${security ? "" : `\n\nPréférences et retrait des e-mails : ${settings}`}`,
  };
}

export function renderClubMail(name: string, items: EmailItem[], now = Date.now()) {
  const subject = items.length === 1 ? emailTypes[items[0].type][0] : "Tes actions au DOL ZIKLUB";
  const rows = items.map(item => {
    const [label, , icon] = emailTypes[item.type];
    const href = siteLink(item.href);
    const cover = item.cover?.startsWith("https://") ? item.cover : null;
    const proposal = item.proposalHref ? siteLink(item.proposalHref) : null;
    const copy = itemCopy(item, now);
    return {
      html: `<div style="padding:16px 0;border-top:1px solid #d5dde4"><img src="${clubSite}${iconPath(icon)}" width="40" height="40" alt="" style="vertical-align:middle;margin-right:8px"><strong>${escapeHtml(label)}</strong><p>${escapeHtml(copy)}</p>${cover ? `<img src="${escapeHtml(cover)}" width="88" alt="${escapeHtml(item.title ? `Pochette de ${item.title}` : "Pochette de l’album")}" style="display:block;height:auto;margin-bottom:12px">` : ""}<a href="${escapeHtml(href)}" style="display:inline-block;background:#173c59;color:#fff;padding:10px 14px;font-weight:bold;text-decoration:none">Ouvrir sur DOL ZIKLUB</a>${proposal ? `<p><a href="${escapeHtml(proposal)}">Proposer mon album</a></p>` : ""}</div>`,
      plain: `${label}\n${copy}\n${href}${proposal ? `\nProposer mon album : ${proposal}` : ""}`,
    };
  });
  return frame(subject, `Salut ${name},`, rows.map(row => row.html).join(""), rows.map(row => row.plain).join("\n\n"));
}

export function renderPasswordRecovery(link: string) {
  const button = "Réinitialiser mon mot de passe";
  const subject = "DOL ZIKLUB — Réinitialisation de ton mot de passe";
  const validity = "Ce lien est à usage unique et reste valable au maximum 15 minutes. Si tu n’es pas à l’origine de cette demande, ignore ce message.";
  return frame(subject, "Salut, tu peux choisir un nouveau mot de passe pour ton compte DOL ZIKLUB.",
    `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#173c59;color:#fff;padding:10px 14px;font-weight:bold;text-decoration:none">${button}</a></p><p>${validity}</p>`,
    `${link}\n\n${validity}`, true);
}

export function renderAdminPasswordRecovery(username: string, needsApproval: boolean) {
  const subject = needsApproval ? "Mot de passe oublié — demande à valider" : "Mot de passe oublié — nouvelle demande";
  const details = needsApproval
    ? "Cette demande doit être vérifiée dans la rubrique « Demandes de récupération »."
    : "La demande est traitée par le parcours automatique.";
  const link = siteLink("/admin");
  return frame(subject, `Le compte « ${username} » a demandé une récupération de mot de passe.`,
    `<p>${details}</p><p><a href="${link}" style="display:inline-block;background:#173c59;color:#fff;padding:10px 14px;font-weight:bold;text-decoration:none">Ouvrir l’administration</a></p>`,
    `${details}\n\n${link}`, true);
}

export function renderConfirmation(code: string) {
  return frame("Confirme ton adresse e-mail", "Saisis ce code dans les paramètres de ton compte.",
    `<p style="font-size:28px;letter-spacing:4px;font-weight:bold">${escapeHtml(code)}</p><p>Il expire dans 10 minutes. Si tu n’es pas à l’origine de cette demande, tu peux ignorer ce message.</p>`,
    `${code}\nCe code expire dans 10 minutes. Si tu n’es pas à l’origine de cette demande, tu peux ignorer ce message.`);
}
