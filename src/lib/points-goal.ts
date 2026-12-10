import { rewardTiers } from "@/lib/rewards";
import { rewardRules } from "@/lib/terms";

export type GoalItem = { id: string; title: string; mp_price: number; stock: number | null; exchanged?: number; min_tier: string | null; active: boolean };
export type PointsGoal =
  | { kind: "ready"; title: string; price: number }
  | { kind: "saving"; title: string; price: number; have: number; reviews: number }
  | null;

const tierRank = (name: string | null) => name ? rewardTiers.findIndex(tier => tier.name === name) : 0;

/**
 * The next thing the member can work toward in the point mall: the cheapest item they can afford now,
 * otherwise the cheapest one still out of reach, with how many first reviews would close the gap.
 * Items above the member's tier or out of stock are not goals.
 */
export function pointsGoal(usable: number, tier: string, items: GoalItem[]): PointsGoal {
  const rank = tierRank(tier);
  const open = items
    .filter(item => item.active && tierRank(item.min_tier) <= rank && (item.stock === null || (item.exchanged ?? 0) < item.stock))
    .sort((a, b) => a.mp_price - b.mp_price);
  const affordable = open.filter(item => item.mp_price <= usable);
  if (affordable.length) {
    const best = affordable[affordable.length - 1];
    return { kind: "ready", title: best.title, price: best.mp_price };
  }
  const next = open[0];
  if (!next) return null;
  return { kind: "saving", title: next.title, price: next.mp_price, have: usable,
    reviews: Math.ceil((next.mp_price - usable) / rewardRules.firstReview.mp) };
}
