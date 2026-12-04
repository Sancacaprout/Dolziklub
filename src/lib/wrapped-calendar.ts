const parisDay = new Intl.DateTimeFormat("sv-SE", { timeZone:"Europe/Paris", year:"numeric", month:"2-digit", day:"2-digit" });

export const wrappedFirstEdition = 2026;
export const wrappedVersion = 1;
export const wrappedEnabled = () => process.env.DOL_WRAPPED_ENABLED === "1";
export const wrappedParisDay = (at: string | Date) => parisDay.format(at instanceof Date ? at : new Date(at));

function parisMidnight(day: string) {
  const utc = new Date(day + "T00:00:00Z");
  const parts = new Intl.DateTimeFormat("en", {timeZone:"Europe/Paris",timeZoneName:"longOffset"}).formatToParts(utc);
  const offset = parts.find(part => part.type === "timeZoneName")?.value.slice(3) || "+00:00";
  return new Date(day + "T00:00:00" + offset).toISOString();
}

export function wrappedCalendar(edition: number, clock: Date = new Date()) {
  const from = edition === wrappedFirstEdition ? null : parisMidnight(`${edition}-01-01`);
  const countdown = parisMidnight(`${edition}-12-01`);
  const opens = parisMidnight(`${edition}-12-15`);
  const ends = parisMidnight(`${edition + 1}-01-01`);
  const now = clock.toISOString();
  const phase = now < countdown ? "locked" : now < opens ? "countdown" : now < ends ? "open" : "archived";
  return { edition, from, countdown, opens, ends, phase, until:now >= ends ? ends : now };
}

export function validWrappedEdition(year: number, now: Date = new Date()) {
  return Number.isInteger(year) && year >= wrappedFirstEdition && year <= Number(wrappedParisDay(now).slice(0,4));
}
