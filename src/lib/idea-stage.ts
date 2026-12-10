import type { CommunityValidation } from "@/lib/ideas/community-validation";
import { rewardRules } from "@/lib/terms";
import { demoBadgeLabel, isDemoMaker } from "@/lib/demo-accounts";

/**
 * Where one idea stands in the four-stage journey, worked out from its community validation row.
 * The thresholds mirror community_validation_status() in the ai_quality_and_badges migration.
 */
export type StageState = "done" | "current" | "upcoming" | "held";
export type IdeaStage = { key: "publish" | "reviews" | "badge" | "next"; title: string; state: StageState; detail: string };
export type IdeaStageSummary = { stages: IdeaStage[]; next: string };

const minReviewers = rewardRules.validation.reviewers;
const minIntent = rewardRules.validation.purchaseIntent;
const minQuality = 60;

export function ideaStage(visibility: "published" | "draft" | undefined, v: CommunityValidation | null | undefined): IdeaStageSummary {
  const draft = visibility === "draft";
  const reviewers = v?.reviewers ?? 0;
  const enough = reviewers >= minReviewers;
  const badge = Boolean(v?.badge_awarded);
  const rechecking = v?.status === "reverification";

  const badgeDetail = (): string => {
    if (badge) return "배지 받음";
    if (rechecking) return "다시 집계하는 중";
    if (!enough) {
      const intent = v?.purchase_percent;
      if (intent === null || intent === undefined) return `구매 의향 ${minIntent}% 이상 필요`;
      return intent >= minIntent ? `구매 의향 ${intent}% · 충족` : `구매 의향 ${intent}% / ${minIntent}%`;
    }
    switch (v?.reason) {
      case "positive_intent_below_target": return `구매 의향 ${v.purchase_percent ?? 0}% / ${minIntent}%`;
      case "quality_unscored": return `AI 채점 ${v.scored_reviews}/${v.reviewers}건`;
      case "high_quality_below_target": return `고품질 평가 ${v.quality_percent ?? 0}% / ${minQuality}%`;
      default: return "기준 충족 · 발급 대기";
    }
  };

  const stages: IdeaStage[] = [
    { key: "publish", title: "공개", state: draft ? "current" : "done", detail: draft ? "아직 초안이에요" : "공개됨" },
    { key: "reviews", title: "평가 모으기", state: draft ? "upcoming" : enough ? "done" : "current",
      detail: `평가자 ${Math.min(reviewers, minReviewers)}/${minReviewers}명` },
    { key: "badge", title: "검증 배지", state: badge ? "done" : rechecking ? "held" : draft || !enough ? "upcoming" : "current",
      detail: badgeDetail() },
    { key: "next", title: "펀딩·거래", state: badge ? "current" : "upcoming",
      detail: badge ? "펀딩·거래소·투자 연결" : "펀딩은 언제든 신청 가능" },
  ];

  let next: string;
  if (draft) next = "아이디어를 공개하면 평가를 받기 시작해요.";
  else if (badge) next = "검증 배지를 받았어요. 펀딩을 신청하거나 거래소·투자 연결에 소개할 수 있어요.";
  else if (rechecking) next = "아이디어 내용이 바뀌었거나 점검 중이라 평가를 다시 집계하고 있어요.";
  else if (!enough) next = `검증 배지까지 평가자 ${minReviewers - reviewers}명이 더 필요해요.`;
  else if (v?.reason === "positive_intent_below_target") next = `평가자는 충분해요. 긍정 구매 의향이 ${minIntent - (v.purchase_percent ?? 0)}%p 더 필요해요.`;
  else if (v?.reason === "quality_unscored") next = "평가자는 충분해요. AI가 평가 품질을 채점하고 있어요.";
  else if (v?.reason === "high_quality_below_target") next = `AI 품질 75점 이상 평가 비율이 ${minQuality - (v.quality_percent ?? 0)}%p 더 필요해요.`;
  else next = "검증 기준을 충족했어요. 배지 발급을 기다리고 있어요.";

  return { stages, next };
}

/**
 * What an idea card shows at a glance. The dot meter carries the usual "collecting reviews" state on its own,
 * so a chip appears only where dots can't say it: validated, checking, sample, draft, deleted, demo.
 * A demo idea (made by the seeded demo accounts) is a worked example: it carries no seats and stays out of the live flow.
 */
export type CardStage = "sample" | "draft" | "deleted" | "demo" | "collecting" | "checking" | "validated";
export type CardStatus = { stage: CardStage; chip?: string; meter?: { value: number; max: number; label: string } };

export function cardStatus(idea: {
  sample?: unknown; visibility?: "published" | "draft"; deletedAt?: string; validated?: boolean; validationReviewers?: number; authorId?: string;
}): CardStatus {
  if (idea.sample) return { stage: "sample", chip: "샘플 프로젝트" };
  if (idea.deletedAt) return { stage: "deleted", chip: "삭제 요청" };
  if (idea.visibility === "draft") return { stage: "draft", chip: "초안" };
  if (isDemoMaker(idea.authorId)) return { stage: "demo", chip: idea.validated ? demoBadgeLabel : "시연 사례" };
  if (idea.validated) return { stage: "validated", chip: "검증 완료" };
  const reviewers = idea.validationReviewers;
  if (reviewers === undefined) return { stage: "collecting" };
  if (reviewers >= minReviewers) {
    return { stage: "checking", chip: "확인 중",
      meter: { value: minReviewers, max: minReviewers, label: `평가자 ${reviewers}명이 모여 검증 조건을 확인하는 중` } };
  }
  return { stage: "collecting",
    meter: { value: reviewers, max: minReviewers, label: `검증 배지까지 평가자 ${reviewers}/${minReviewers}명` } };
}

/** Which step of the home page's flow strip an idea is in. Samples, demo cases, drafts and deleted ideas are not part of the flow. */
export type FlowStage = "collecting" | "validated";
export const flowStages: readonly FlowStage[] = ["collecting", "validated"];

export function flowStage(idea: Parameters<typeof cardStatus>[0]): FlowStage | null {
  const stage = cardStatus(idea).stage;
  if (stage === "collecting" || stage === "checking") return "collecting";
  return stage === "validated" ? "validated" : null;
}

export function flowCounts(ideas: Parameters<typeof cardStatus>[0][]) {
  let collecting = 0, validated = 0;
  for (const idea of ideas) {
    const stage = flowStage(idea);
    if (stage === "collecting") collecting++;
    else if (stage === "validated") validated++;
  }
  return { collecting, validated };
}

/** The review button's label: the first-review reward is shown only where it can actually be earned. */
export function reviewCallToAction(idea: { sample?: unknown; authorId?: string; visibility?: "published" | "draft" }, viewerId?: string, reviewed = false) {
  if (idea.sample) return { label: "체험 평가", reward: undefined };
  if (idea.visibility === "draft" || (viewerId && idea.authorId === viewerId)) return null;
  if (reviewed) return { label: "내 평가 보기", reward: undefined };
  return { label: "평가하기", reward: `+${rewardRules.firstReview.mp}P` };
}
