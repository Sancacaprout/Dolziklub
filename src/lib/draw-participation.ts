export const drawVoteTypes = ["standard", "global"] as const;
export type DrawVoteType = (typeof drawVoteTypes)[number];
export type DrawVote = { edition: number; answer: boolean | null };
export type DrawVotes = Record<DrawVoteType, DrawVote>;
export type DrawOffer = Partial<Record<DrawVoteType, number>>;
export type GlobalDrawSelection = { edition: number; participants: string[]; overrides: string[] };

export const drawVoteLabels = { standard: "Classique", global: "Global" };

export function drawAnswerLabel(answer: boolean | null) {
  return answer === true ? "Oui" : answer === false ? "Non" : "Pas encore répondu";
}

export function recentDrawFirst(first: { draw_number: number }, second: { draw_number: number }) {
  return second.draw_number - first.draw_number;
}
