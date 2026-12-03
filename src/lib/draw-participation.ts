export const drawVoteTypes = ["standard", "global"] as const;
export type DrawVoteType = (typeof drawVoteTypes)[number];
export const drawParticipationLabels = { yes: "Oui", no: "Non", waiting: "En attente", confirm: "À confirmer" } as const;
export type DrawParticipationState = keyof typeof drawParticipationLabels;
export type DrawParticipation = {
  cycle: number;
  state: DrawParticipationState;
  answer: boolean | null;
  editions: Record<DrawVoteType, number | null>;
  answers: Record<DrawVoteType, boolean | null>;
};
export type DrawOffer = Partial<Record<DrawVoteType, number>>;
export type GlobalDrawSelection = { edition: number; participants: string[]; overrides: string[] };

export const drawVoteLabels = { standard: "Classique", global: "Global" };

export function recentDrawFirst(first: { draw_number: number }, second: { draw_number: number }) {
  return second.draw_number - first.draw_number;
}
