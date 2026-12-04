export const assistanceBase = "/admin/assistance/site";

export function inAssistance(pathname: string) {
  return pathname === assistanceBase || pathname.startsWith(assistanceBase + "/");
}

export function assistanceHref(href: string) {
  const path = href.split(/[?#]/, 1)[0];
  if (inAssistance(path) || !href.startsWith("/") || href.startsWith("//")) return href;
  if (path === "/compte") return assistanceBase + "/profil";
  if (path === "/" || /^\/(?:tableur|albums|membres|classements|hasard|mises-a-jour|confidentialite|conditions|cookies)(?:\/[\w-]+)?$/.test(path)) {
    return assistanceBase + (path === "/" ? href.slice(1) : href);
  }
  return assistanceBase + "/indisponible";
}
