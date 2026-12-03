import type { JukeboxData, JukeboxDetail, JukeboxEntry, JukeboxPerson, JukeboxResult, JukeboxReview, JukeboxSlot, JukeboxTrack } from "./jukebox";

export const testScenarios = {
  playing: "En diffusion",
  transition: "Transition entre deux morceaux",
  ending: "Fin dans 15 secondes",
  ended: "Diffusion terminée",
  sunday: "Bilan du dimanche",
  sundayThree: "Bilan du dimanche — 3 morceaux",
  empty: "Programmation vide",
  full: "Programmation complète",
};

export type TestScenario = keyof typeof testScenarios;
export type TestReviews = Record<number, JukeboxReview[]>;

export const sundaySlots = ["Lundi / mardi", "Mercredi / jeudi", "Vendredi / samedi"] as const;

export function generateSundayReviews(tracks: JukeboxTrack[], alternate: boolean): TestReviews {
  const notes = alternate ? [[4, 4, 4], [1.5, 5, 2.5, 4], [5, 5]] : [[5, 5], [1, 2.5, 4.5, 3], [3.5, 3.5, 3.5]];
  const comments = ["Le refrain m’est resté en tête.", "La production donne envie de le réécouter.", "Le rythme m’a surpris.", "Une écoute qui divise autour de la table."];
  return Object.fromEntries(tracks.map((track, slot) => [
    track.id,
    notes[slot].map((rating, index) => ({
      id: `sunday-${track.id}-${index}`, rating,
      comment: "Verdict fictif · " + comments[(slot + index + Number(alternate)) % comments.length],
      author: { name: "Membre fictif " + (index + 1), username: null, avatarPath: null },
      own: false, hidden: false,
    })),
  ]));
}

// Fixed winter week keeps the simulated calendar and countdown deterministic.
const week = "2026-01-05";
const days = ["2026-01-05", "2026-01-07", "2026-01-09", "2026-01-12", "2026-01-14", "2026-01-16"];
const ends = ["2026-01-07", "2026-01-09", "2026-01-11", "2026-01-14", "2026-01-16", "2026-01-18"];
const atMidnight = (day: string) => new Date(day + "T00:00:00+01:00").toISOString();
const reviewer: JukeboxPerson = { name: "Toi (test)", username: null, avatarPath: null };

export function editTestReview(reviews: JukeboxReview[], action: "saveReview" | "deleteReview" | "sample", rating = 0, comment = "") {
  if (action === "sample") {
    const number = reviews.filter(review => !review.own).length + 1;
    return [...reviews, {
      id: "sample-" + number,
      rating: [5, 3.5, 4.5, 2][(number - 1) % 4],
      comment: "Exemple de verdict " + number + ".",
      author: { ...reviewer, name: "Membre fictif " + number },
      hidden: false,
      own: false,
    }];
  }
  if (action === "deleteReview") return reviews.filter(review => !review.own);
  const review = { id: "admin-test", rating, comment: comment.trim(), hidden: false, own: true, author: reviewer };
  return reviews.some(item => item.own)
    ? reviews.map(item => item.own ? review : item)
    : [...reviews, review];
}

function summarize(entry: JukeboxEntry, reviews: JukeboxReview[]): JukeboxResult {
  const count = reviews.length;
  const mean = count ? reviews.reduce((sum, review) => sum + review.rating, 0) / count : 0;
  const spread = count ? Math.sqrt(reviews.reduce((sum, review) => sum + (review.rating - mean) ** 2, 0) / count) : 0;
  return { ...entry, count, average: count ? Number(mean.toFixed(9)) : null, spread: count ? Number(spread.toFixed(9)) : null };
}

export function simulateJukebox(scenario: TestScenario, tracks: JukeboxTrack[], reviews: TestReviews) {
  const clock: Record<TestScenario, string> = {
    playing: "2026-01-05T12:00:00+01:00",
    transition: "2026-01-05T12:00:00+01:00",
    ending: "2026-01-06T23:59:45+01:00",
    ended: "2026-01-07T00:00:00+01:00",
    sunday: "2026-01-11T00:00:00+01:00",
    sundayThree: "2026-01-11T00:00:00+01:00",
    empty: "2026-01-05T12:00:00+01:00",
    full: "2026-01-05T00:00:00+01:00",
  };
  const now = new Date(clock[scenario]).toISOString();
  const sunday = scenario === "sunday" || scenario === "sundayThree";
  const weeklyTracks = scenario === "sunday" ? tracks.slice(0, 3).reverse() : tracks.slice(0, 3);
  const schedule: JukeboxSlot[] = days.map((slot, index) => {
    const slotWeek = index < 3 ? week : days[3];
    const start = atMidnight(slot);
    const end = atMidnight(ends[index]);
    const track = sunday
      ? weeklyTracks[scenario === "sundayThree" ? index : index - (3 - weeklyTracks.length)]
      : scenario !== "empty" && index === 0 ? tracks[0] : undefined;
    const owner = { name: "Proposeur fictif " + (index + 1), username: null, avatarPath: null };
    const entry: JukeboxEntry | null = track ? {
      id: "test-" + track.id, slot, week: slotWeek, start, end, owner, own: false,
      state: "booked", track, note: null,
    } : null;
    const occupied = Boolean(entry) || scenario === "full";
    const status = now < start ? (occupied ? "reserved" : "free")
      : occupied ? (now < end ? "active" : "ended") : "expired";
    return { slot, week: slotWeek, start, end, entry, owner: occupied ? owner : null, status };
  });
  const nextSlot = schedule.find(slot => slot.status === "free")?.slot ?? null;
  const archive = schedule.flatMap(({ entry }) => entry?.track
    ? [summarize(entry, reviews[entry.track.id] ?? [])] : []).reverse();
  const data: JukeboxData = {
    now, week, sunday, nextChange: "", nextSlot,
    unavailable: nextSlot ? null : "full", nextOpening: atMidnight(days[3]), schedule, archive,
  };
  return data;
}

export function testJukeboxDetail(entry: JukeboxResult | undefined, now: string, reviews: TestReviews): JukeboxDetail | null {
  if (!entry?.track) return null;
  return {
    ...entry, reviews: reviews[entry.track.id] ?? [], ownHidden: false,
    canReview: now >= entry.start && now < entry.end, audit: null, deliveries: null,
  };
}
