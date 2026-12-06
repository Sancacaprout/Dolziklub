import { reservePath } from "@/lib/personal-album-reserve";

export const drawSections = {
  participation: "next-draw-title",
  proposal: "proposer-un-album",
  review: "donner-un-verdict",
  bonus: "ecoutes-bonus",
  archive: "archives-tirages",
} as const;

export const jukeboxSections = {
  air: "jukebox-diffusion",
  programme: "jb-programme-title",
  recap: "bilan-semaine",
  charts: "palmares-jukebox",
  history: "historique-jukebox",
} as const;

type NavigationEntry = {
  label: string;
  href: string;
  membersOnly?: boolean;
  assistance?: boolean;
  assistanceOnly?: boolean;
  className?: string;
  defaultSection?: boolean;
};

type NavigationGroup = { id: string; label: string; entries: NavigationEntry[] };

export const navigationGroups: NavigationGroup[] = [
  { id: "tirages", label: "Tirages", entries: [
    { label: "Participer au prochain tirage", href: `/tableur#${drawSections.participation}`, membersOnly: true },
    { label: "Proposer un album", href: `/tableur#${drawSections.proposal}`, membersOnly: true },
    { label: "Donner un verdict", href: `/tableur#${drawSections.review}`, membersOnly: true },
    { label: "Écoutes supplémentaires et bonus", href: `/tableur#${drawSections.bonus}`, membersOnly: true },
    { label: "Tableur et archives", href: `/tableur#${drawSections.archive}`, defaultSection: true },
    { label: "Tableur et archives", href: "/tableur", assistance: true, assistanceOnly: true },
  ] },
  { id: "musique", label: "Musique", entries: [
    { label: "Tous les albums", href: "/albums", assistance: true },
    { label: "Ma réserve personnelle", href: reservePath, membersOnly: true },
    { label: "Classements", href: "/classements", assistance: true },
    { label: "Album au hasard ↗", href: "/hasard", className: "random-link", assistance: true },
  ] },
  { id: "jukebox", label: "Le Jukebox", entries: [
    { label: "Morceau en diffusion", href: `/jukebox#${jukeboxSections.air}`, defaultSection: true },
    { label: "Programmer un morceau", href: `/jukebox#${jukeboxSections.programme}`, membersOnly: true },
    { label: "Bilan de la semaine", href: `/jukebox#${jukeboxSections.recap}`, membersOnly: true },
    { label: "Palmarès", href: `/jukebox#${jukeboxSections.charts}`, membersOnly: true },
    { label: "Historique", href: `/jukebox#${jukeboxSections.history}`, membersOnly: true },
  ] },
  { id: "club", label: "Le Club", entries: [
    { label: "Membres", href: "/membres", assistance: true },
    { label: "Le Tribunal", href: "/tribunal" },
    { label: "Mèmes", href: "/memes" },
    { label: "Idées", href: "/idees" },
    { label: "Mises à jour", href: "/mises-a-jour", assistance: true },
  ] },
];

export const accountEntries: NavigationEntry[] = [
  { label: "Mon profil", href: "/compte", defaultSection: true },
  { label: "Mes préférences et notifications", href: "/compte#notifications-email" },
];

export function activeNavigationEntry(entries: NavigationEntry[], pathname: string, hash: string) {
  const section = entries.find(entry => entry.href === `${pathname}#${hash}`);
  if (section) return section.href;

  return entries
    .filter(entry => {
      const [path] = entry.href.split("#");
      return (!entry.href.includes("#") || entry.defaultSection) &&
        (pathname === path || (path !== "/" && pathname.startsWith(path + "/")));
    })
    .sort((a, b) => b.href.split("#")[0].length - a.href.split("#")[0].length)[0]?.href;
}
