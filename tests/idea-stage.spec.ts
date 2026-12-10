import { expect, test } from "@playwright/test";
import type { CommunityValidation } from "../src/lib/ideas/community-validation";
import { cardStatus, flowCounts, flowStage, ideaStage, reviewCallToAction } from "../src/lib/idea-stage";
import { pointsGoal } from "../src/lib/points-goal";
import { demoMakerIds } from "../src/lib/demo-accounts";

const base: CommunityValidation = {
  idea_id: "i", idea_version: 1, reviewers: 0, scored_reviews: 0, high_quality_reviews: 0, positive_intent_reviews: 0,
  purchase_percent: null, quality_percent: null, status: "collecting_reviews", reason: "insufficient_reviewers",
  badge_awarded: false, benefits_held: false, recheck_due_at: null,
};
const states = (s: ReturnType<typeof ideaStage>) => s.stages.map(stage => stage.state);

test("아이디어 진행 단계: 초안·평가 모집·조건 미달·배지", () => {
  expect(states(ideaStage("draft", null))).toEqual(["current", "upcoming", "upcoming", "upcoming"]);

  const collecting = ideaStage("published", {...base, reviewers: 12});
  expect(states(collecting)).toEqual(["done", "current", "upcoming", "upcoming"]);
  expect(collecting.next).toBe("검증 배지까지 평가자 3명이 더 필요해요.");
  expect(ideaStage("published", null).next).toBe("검증 배지까지 평가자 15명이 더 필요해요.");
  // While reviewers are still gathering, the badge step reports intent as it stands rather than repeating the rule.
  expect(collecting.stages[2].detail).toBe("구매 의향 40% 이상 필요");
  expect(ideaStage("published", {...base, reviewers: 8, purchase_percent: 50}).stages[2].detail).toBe("구매 의향 50% · 충족");
  expect(ideaStage("published", {...base, reviewers: 8, purchase_percent: 30}).stages[2].detail).toBe("구매 의향 30% / 40%");

  const lowIntent = ideaStage("published", {...base, reviewers: 20, purchase_percent: 25, status: "criteria_not_met", reason: "positive_intent_below_target"});
  expect(states(lowIntent)).toEqual(["done", "done", "current", "upcoming"]);
  expect(lowIntent.stages[2].detail).toBe("구매 의향 25% / 40%");
  expect(lowIntent.next).toContain("15%p");

  const awarded = ideaStage("published", {...base, reviewers: 18, purchase_percent: 55, status: "criteria_met", reason: "issuance_disabled", badge_awarded: true});
  expect(states(awarded)).toEqual(["done", "done", "done", "current"]);

  const recheck = ideaStage("published", {...base, reviewers: 18, status: "reverification", reason: "conditions_changed"});
  expect(recheck.stages[2].state).toBe("held");
});

test("아이디어 카드 상태: 단계 칩·진행 막대·평가 버튼 보상", () => {
  expect(cardStatus({validationReviewers: 4})).toEqual({stage: "collecting", meter: {value: 4, max: 15, label: "검증 배지까지 평가자 4/15명"}});
  expect(cardStatus({validationReviewers: 16}).stage).toBe("checking");
  expect(cardStatus({validated: true, validationReviewers: 16})).toEqual({stage: "validated", chip: "검증 완료"});
  expect(cardStatus({sample: {}, validated: true}).stage).toBe("sample");
  expect(cardStatus({visibility: "draft"}).chip).toBe("초안");
  expect(cardStatus({}).meter).toBeUndefined();

  expect(reviewCallToAction({authorId: "a"}, "b")).toEqual({label: "평가하기", reward: "+5P"});
  expect(reviewCallToAction({authorId: "a"}, "a")).toBeNull();
  expect(reviewCallToAction({authorId: "a"}, "b", true)).toEqual({label: "내 평가 보기", reward: undefined});
  expect(reviewCallToAction({sample: {}})).toEqual({label: "체험 평가", reward: undefined});
});

test("홈 흐름 숫자와 포인트 목표", () => {
  expect(flowCounts([{validationReviewers: 3}, {validationReviewers: 16}, {validated: true}, {sample: {}}, {visibility: "draft"}]))
    .toEqual({collecting: 2, validated: 1});
  expect([{validationReviewers: 16}, {validated: true}, {sample: {}}, {deletedAt: "x"}].map(flowStage))
    .toEqual(["collecting", "validated", null, null]);

  // Demo cases are labelled as such and stay out of the live flow, validated or not.
  const demoMaker = demoMakerIds[0];
  expect(cardStatus({authorId: demoMaker, validated: true, validationReviewers: 19})).toEqual({stage: "demo", chip: "시연 검증"});
  expect(cardStatus({authorId: demoMaker, validationReviewers: 8})).toEqual({stage: "demo", chip: "시연 사례"});
  expect(flowStage({authorId: demoMaker, validated: true})).toBeNull();
  expect(flowCounts([{authorId: demoMaker, validated: true}, {authorId: "real", validated: true}])).toEqual({collecting: 0, validated: 1});

  const item = (id: string, price: number, extra: Partial<{stock: number | null; exchanged: number; min_tier: string | null; active: boolean}> = {}) =>
    ({id, title: id, mp_price: price, stock: null, exchanged: 0, min_tier: null, active: true, ...extra});
  const items = [item("커피", 50), item("굿즈", 120), item("고수 전용", 30, {min_tier: "Advanced"}), item("품절", 10, {stock: 1, exchanged: 1})];
  expect(pointsGoal(32, "Newcomer", items)).toEqual({kind: "saving", title: "커피", price: 50, have: 32, reviews: 4});
  expect(pointsGoal(60, "Newcomer", items)).toEqual({kind: "ready", title: "커피", price: 50});
  expect(pointsGoal(60, "Newcomer", [])).toBeNull();
});