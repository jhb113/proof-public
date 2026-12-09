export const rewardTiers = [
  { name: "Newcomer", minimum: 0 },
  { name: "Contributor", minimum: 100 },
  { name: "Skilled", minimum: 300 },
  { name: "Advanced", minimum: 800 },
  { name: "Master", minimum: 2000 },
] as const;

export type RewardTier = typeof rewardTiers[number]["name"];

/** Tier benefits. Mirrors proof_private.tier_mp_rate in the database. */
export const tierBenefits: Record<RewardTier, {mpRate: number; perks: string}> = {
  Newcomer: {mpRate: 100, perks: "MP 할인 1 MP = 100원"},
  Contributor: {mpRate: 110, perks: "1 MP = 110원"},
  Skilled: {mpRate: 120, perks: "1 MP = 120원 · Skilled 전용 교환 상품"},
  Advanced: {mpRate: 130, perks: "1 MP = 130원 · Advanced 전용 교환 상품"},
  Master: {mpRate: 150, perks: "1 MP = 150원 · 모든 전용 교환 상품"},
};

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
  /** Won value of 1 MP for this member's REP tier. */
  mp_rate?: number | null;
  entries: RewardEntry[];
};
