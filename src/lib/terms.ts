import type { RewardTier } from "@/lib/rewards";

/**
 * Korean display terms used across the site. Database values (tier keys such as
 * "Newcomer", reward kinds, column names) stay unchanged; only what people read
 * comes from here, so every screen names the same thing the same way.
 */
export const terms = {
  rep: "활동 점수",
  mp: "포인트",
  /** pending_mp: points the member holds; reserved pledges are subtracted where "usable" is shown. */
  pendingMp: "보유 포인트",
  helpful: "도움돼요",
  badge: "검증 우수 배지",
  demo: "시연용",
} as const;

export const areas = {
  ideas: { href: "/ideas", label: "아이디어", short: "아이디어" },
  funding: { href: "/funding", label: "펀딩", short: "펀딩" },
  marketplace: { href: "/marketplace", label: "거래소", short: "거래소" },
  investors: { href: "/investors", label: "투자 연결", short: "투자" },
  rewards: { href: "/rewards", label: "포인트 교환", short: "포인트" },
  guide: { href: "/guide", label: "이용 안내", short: "안내" },
} as const;

export const tierLabels: Record<RewardTier, string> = {
  Newcomer: "새싹",
  Contributor: "기여자",
  Skilled: "숙련",
  Advanced: "고수",
  Master: "마스터",
};

export function tierLabel(tier: string | null | undefined) {
  return tier && tier in tierLabels ? tierLabels[tier as RewardTier] : tierLabels.Newcomer;
}

const number = new Intl.NumberFormat("ko-KR");

/** 1,200P */
export function formatMp(value: number) {
  return `${number.format(value)}P`;
}

/** 120점 */
export function formatRep(value: number) {
  return `${number.format(value)}점`;
}

/** Signed amounts for ledgers: +10P, -5점 */
export function formatDelta(value: number, unit: "P" | "점") {
  return `${value > 0 ? "+" : ""}${number.format(value)}${unit}`;
}

/** Reward rules shown on the guide page and home. Mirrors the reward migrations. */
export const rewardRules = {
  firstReview: { rep: 5, mp: 5 },
  helpful: { rep: 2, mp: 3 },
  aiQuality: { threshold: 75, rep: 10, mp: 10 },
  dailyCap: { rep: 40, mp: 60 },
  validation: { reviewers: 15, purchaseIntent: 40 },
  mpDiscountShare: "후원 금액의 절반",
} as const;
