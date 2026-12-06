export type JukeboxTrack = {
  id: number; title: string; artist: string; album: string | null; duration: number | null;
  cover: string | null; preview: string | null; year: number | null; isrc: string | null; palette?: string[]; appearanceVersion?: number;
};
export type PublicJukeboxTrack = Pick<JukeboxTrack, "id" | "title" | "artist" | "album" | "year" | "duration" | "cover" | "preview" | "palette">;
export type PublicJukeboxBroadcast = { end: string; track: PublicJukeboxTrack };
export type PublicJukeboxData = { now: string; broadcast: PublicJukeboxBroadcast | null };

export type JukeboxPerson = { name: string; username: string | null; avatarPath: string | null };
export type JukeboxEntry = {
  id: string; slot: string; week: string; start: string; end: string; owner: JukeboxPerson; own: boolean;
  state: "booked" | "cancelled" | "withdrawn"; track: JukeboxTrack | null; note: string | null;
};
export type JukeboxResult = JukeboxEntry & { count: number; average: number | null; spread: number | null };
export type JukeboxSlot = {
  slot: string; week: string; start: string; end: string;
  status: "free" | "reserved" | "expired" | "active" | "ended" | "withdrawn";
  owner: JukeboxPerson | null; entry: JukeboxEntry | null;
};
export type JukeboxData = {
  now: string; week: string; sunday: boolean; nextChange: string; nextSlot: string | null;
  unavailable: "reserved" | "full" | null; nextOpening: string; schedule: JukeboxSlot[]; archive: JukeboxResult[];
  seenBroadcast?: string | null;
  seenSunday?: string | null;
};
export type JukeboxReview = { id: string; rating: number; comment: string; hidden: boolean; own: boolean; author: JukeboxPerson };
export type JukeboxDetail = JukeboxEntry & {
  reviews: JukeboxReview[]; ownHidden: boolean; canReview: boolean;
  audit: { action: string; at: string; detail: { reason?: string; from?: string; to?: string }; actor: JukeboxPerson }[] | null;
  deliveries: Record<string, number> | null;
};

export const awards = {
  weekly: "Meilleure moyenne", favorite: "Le plus de verdicts",
  divided: "La zizanie", agreed: "Tous d’accord", perfect: "Le sans-faute",
};
export type Award = keyof typeof awards;
export const awardKeys = Object.keys(awards) as Award[];

export function jukeboxDistinctions(rows: JukeboxResult[]) {
  const rated = rows.filter(r => r.count > 0 && r.average !== null);
  const dispersions = rated.filter(r => r.count >= 2 && r.spread !== null);
  const best = (items: JukeboxResult[], score: (entry: JukeboxResult) => number, descending = true) => {
    if (!items.length) return [];
    const direction = descending ? 1 : -1;
    const record = items.reduce((value, row) => Math.max(value, score(row) * direction), -Infinity);
    return items.filter(row => score(row) * direction === record);
  };
  return {
    weekly: best(rated, r => r.average!),
    favorite: best(rated, r => r.count),
    divided: best(dispersions, r => r.spread!),
    agreed: best(dispersions, r => r.spread!, false),
    perfect: rated.filter(r => r.average === 5),
  };
}

export function deezerTrackId(raw: string) {
  if (/^[1-9]\d{0,14}$/.test(raw)) return Number(raw);
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        !["www.deezer.com","deezer.com","m.deezer.com"].includes(url.hostname)) return null;
    const id = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?track\/([1-9]\d{0,14})\/?$/i.exec(url.pathname)?.[1];
    return id ? Number(id) : null;
  } catch { return null; }
}

export function formatJukeboxDate(date: string, weekday = true) {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", weekday: weekday ? "short" : undefined, day: "numeric", month: "short",
  }).format(new Date(date.length === 10 ? date + "T12:00:00Z" : date));
}

export function durationLabel(seconds: number | null) {
  return seconds && seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "";
}

const calendarDate = (date: string) => new Date(date + "T12:00:00Z");
const paris = "Europe/Paris";

export function jukeboxCalendarDay(date: string) {
  const value=calendarDate(date);
  const parts=new Intl.DateTimeFormat("fr-FR",{timeZone:paris,weekday:"long",day:"numeric",month:"long"}).formatToParts(value);
  return {
    day:parts.find(part=>part.type==="day")?.value ?? "",
    weekday:parts.find(part=>part.type==="weekday")?.value ?? "",
    month:parts.find(part=>part.type==="month")?.value ?? "",
  };
}

export function formatJukeboxWeek(week: string) {
  const first=calendarDate(week);
  const last=new Date(first);
  last.setUTCDate(last.getUTCDate()+6);
  const full=new Intl.DateTimeFormat("fr-FR",{timeZone:paris,day:"numeric",month:"long",year:"numeric"});
  const month=new Intl.DateTimeFormat("fr-FR",{timeZone:paris,day:"numeric",month:"long"});
  const start=first.getUTCFullYear()!==last.getUTCFullYear() ? full.format(first)
    : first.getUTCMonth()!==last.getUTCMonth() ? month.format(first)
    : new Intl.DateTimeFormat("fr-FR",{timeZone:paris,day:"numeric"}).format(first);
  return `Du ${start} au ${full.format(last)}`;
}

export function formatJukeboxTime(value: string) {
  const date=new Date(value);
  const day=new Intl.DateTimeFormat("fr-FR",{timeZone:paris,weekday:"long",day:"numeric",month:"long"}).format(date);
  const clock=new Intl.DateTimeFormat("fr-FR",{timeZone:paris,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(date);
  return `${day} à ${clock.replace(":00"," h").replace(":"," h ")}`;
}

export function visibleJukeboxTrack(slot: JukeboxSlot, admin: boolean) {
  if (slot.status==="reserved" && !admin) return null;
  return slot.entry?.track ?? null;
}
