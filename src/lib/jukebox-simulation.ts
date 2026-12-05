import type { JukeboxData, JukeboxDetail, JukeboxEntry, JukeboxPerson, JukeboxResult, JukeboxReview, JukeboxSlot, JukeboxTrack } from "./jukebox";

export const testScenarios = {
  playing: "En diffusion",
  transition: "Transition entre deux morceaux",
  ending: "Fin dans 15 secondes",
  ended: "Diffusion terminée",
  sunday: "Bilan du dimanche",
  sundayThree: "Bilan du dimanche — 3 morceaux",
  accelerated: "Semaine complète accélérée",
  empty: "Programmation vide",
  full: "Programmation complète",
};

export type TestScenario = keyof typeof testScenarios;
export type TestReview = JukeboxReview & { at?: string };
export type TestReviews = Record<number, TestReview[]>;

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
export const acceleratedBroadcastMs = 20_000;

type ScheduledVerdict = { afterMs: number; review: TestReview };
export type AcceleratedWeek = {
  step: number;
  phase: "transition" | "broadcast" | "recap";
  elapsed: number;
  paused: boolean;
  seed: number;
  plan: ScheduledVerdict[][];
  additional: TestReviews;
};

const verdictComments = [
  "Le refrain m’est resté en tête après l’écoute.",
  "La basse porte le morceau sans étouffer le reste.",
  "La voix me plaît, mais le dernier couplet s’étire.",
  "J’ai préféré l’intro à la montée finale.",
  "Les arrangements prennent un autre relief au casque.",
  "La batterie donne envie de remettre le morceau.",
  "La structure m’a surpris dès la deuxième écoute.",
  "Le morceau reste agréable même sans grand refrain.",
];

function broadcastTime(step: number, elapsed: number) {
  const start = Date.parse(atMidnight(step < 3 ? days[step] : ends[2]));
  if (step === 3) return new Date(start).toISOString();
  const end = Date.parse(atMidnight(ends[step]));
  return new Date(start + Math.floor((end - start) * elapsed / acceleratedBroadcastMs)).toISOString();
}

export function startAcceleratedWeek(tracks: JukeboxTrack[], seed: number): AcceleratedWeek {
  const notes = [
    [5, 4.5, 5, 4.5, 5],
    [1, 4.5, 2, 5, 3, 1.5],
    [3.5, 3.5, 3.5, 3.5],
  ];
  const plan = tracks.map((track, step) => notes[step].map((_, index, ratings) => {
    const afterMs = 2_500 + index * 2_550 + ((seed * 137 + step * 263 + index * 307) % 800);
    return {
      afterMs,
      review: {
        id: "week-" + track.id + "-" + index,
        rating: ratings[(index + seed) % ratings.length],
        comment: verdictComments[(index + step * 2 + seed) % verdictComments.length],
        author: { name: "Auditeur fictif " + (index + 1), username: null, avatarPath: null },
        hidden: false, own: false, at: broadcastTime(step, afterMs),
      },
    };
  }));
  return { step: 0, phase: "transition", elapsed: 0, paused: false, seed, plan, additional: {} };
}

export function tickAcceleratedWeek(run: AcceleratedWeek, delta: number): AcceleratedWeek {
  if (run.paused || run.phase !== "broadcast") return run;
  const elapsed = run.elapsed + delta;
  return elapsed >= acceleratedBroadcastMs
    ? { ...run, elapsed: 0, step: run.step + 1, phase: "transition" }
    : { ...run, elapsed };
}

export function finishAcceleratedTransition(run: AcceleratedWeek): AcceleratedWeek {
  if (run.phase !== "transition") return run;
  return { ...run, phase: run.step === 3 ? "recap" : "broadcast" };
}

export function acceleratedWeekSnapshot(run: AcceleratedWeek, tracks: JukeboxTrack[]) {
  const now = broadcastTime(run.step, run.elapsed);
  const reviews: TestReviews = {};
  for (const [step, track] of tracks.entries()) {
    if (step > run.step) break;
    const until = step < run.step ? acceleratedBroadcastMs : run.elapsed;
    reviews[track.id] = [
      ...run.plan[step].filter(event => event.afterMs <= until).map(event => event.review),
      ...run.additional[track.id] ?? [],
    ].sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  }
  return { now, reviews };
}

export function editAcceleratedReview(run: AcceleratedWeek, trackId: number, action: "saveReview" | "deleteReview" | "sample", rating = 0, comment = "") {
  if (run.paused || run.phase !== "broadcast") return run;
  const current = run.additional[trackId] ?? [];
  if (action === "sample" && current.some(review => !review.own)) return run;
  const at = broadcastTime(run.step, run.elapsed);
  const next = action === "sample" ? [...current, {
    id: "week-guest-" + trackId, rating: 4, comment: "Le tempo m’a accroché dès les premières mesures.",
    author: { name: "Invité fictif", username: null, avatarPath: null }, hidden: false, own: false, at,
  }] : editTestReview(current, action, rating, comment).map(review => review.own ? { ...review, at } : review);
  return { ...run, additional: { ...run.additional, [trackId]: next } };
}

const reviewer: JukeboxPerson = { name: "Toi (test)", username: null, avatarPath: null };

export function editTestReview(reviews: TestReview[], action: "saveReview" | "deleteReview" | "sample", rating = 0, comment = "") {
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

export function simulateJukebox(scenario: TestScenario, tracks: JukeboxTrack[], reviews: TestReviews, virtualNow?: string) {
  const clock: Record<TestScenario, string> = {
    playing: "2026-01-05T12:00:00+01:00",
    transition: "2026-01-05T12:00:00+01:00",
    ending: "2026-01-06T23:59:45+01:00",
    ended: "2026-01-07T00:00:00+01:00",
    sunday: "2026-01-11T00:00:00+01:00",
    sundayThree: "2026-01-11T00:00:00+01:00",
    accelerated: atMidnight(week),
    empty: "2026-01-05T12:00:00+01:00",
    full: "2026-01-05T00:00:00+01:00",
  };
  const accelerated = scenario === "accelerated";
  const now = accelerated && virtualNow ? virtualNow : new Date(clock[scenario]).toISOString();
  const sunday = scenario === "sunday" || scenario === "sundayThree" || (accelerated && now >= atMidnight(ends[2]));
  const weeklyTracks = scenario === "sunday" ? tracks.slice(0, 3).reverse() : tracks.slice(0, 3);
  const schedule: JukeboxSlot[] = days.map((slot, index) => {
    const slotWeek = index < 3 ? week : days[3];
    const start = atMidnight(slot);
    const end = atMidnight(ends[index]);
    const track = accelerated ? weeklyTracks[index] : sunday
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
  const archive = schedule.flatMap(({ entry }) => entry?.track && (!accelerated || entry.start <= now)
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
