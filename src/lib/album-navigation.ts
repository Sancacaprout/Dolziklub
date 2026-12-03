const returnRoutes = new Map([
  ["/", "Retour à l’accueil"],
  ["/albums", "Retour au bac"],
  ["/classements", "Retour aux classements"],
  ["/hasard", "Retour au tirage"],
  ["/membres", "Retour aux membres"],
  ["/tableur", "Retour au tableur"],
]);

export function albumReturn(raw?: string | string[]) {
  const fallback = { href: "/albums", label: "Retour au bac" };
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  const url = new URL(raw, "https://dol-ziklub.invalid");
  if (url.origin !== "https://dol-ziklub.invalid" || url.pathname !== raw.split(/[?#]/, 1)[0]) return fallback;
  const label = returnRoutes.get(url.pathname)
    ?? (/^\/membres\/[\w-]+$/.test(url.pathname) ? "Retour au profil" : undefined)
    ?? (/^\/albums\/[\w-]+$/.test(url.pathname) ? "Retour à l’album précédent" : undefined);
  if (!label) return fallback;
  const anchor = /^#[\w-]+$/.test(url.hash) ? url.hash : "";
  return { href: url.pathname + anchor, label };
}
