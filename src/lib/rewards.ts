export const rewardTiers = [
  { name: "Newcomer", minimum: 0 },
  { name: "Contributor", minimum: 100 },
  { name: "Skilled", minimum: 300 },
  { name: "Advanced", minimum: 800 },
  { name: "Master", minimum: 2000 },
] as const;

export type RewardTier = typeof rewardTiers[number]["name"];

export function rewardTierFor(rep: number): RewardTier {
  return (rewardTiers.findLast(tier => rep >= tier.minimum) ?? rewardTiers[0]).name;
}

export type RewardEntry = {
  id: number;
  kind: "first_review" | "helpful" | "ai_quality" | "adjustment";
  state: "recorded" | "cap_pending";
  rep_delta: number;
  pending_mp_delta: number;
  available_mp_delta: number;
  requested_rep: number;
  requested_mp: number;
  created_at: string;
  reason: string | null;
  idea_id: string | null;
  review_id: string | null;
  adjusts_event_id: number | null;
};

export type RewardSummary = {
  rep: number;
  pending_mp: number;
  available_mp: number;
  /** Provisional MP not held by a reserved mock pledge; null when unavailable. */
  usable_mp?: number | null;
  entries: RewardEntry[];
};
