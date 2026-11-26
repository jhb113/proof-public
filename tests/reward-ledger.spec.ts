import { expect, test } from "@playwright/test";
import { rewardTierFor, type RewardSummary } from "../src/lib/rewards";
import { fixtureUser, installBackendFixture } from "./helpers/backend-fixture";

const rewards: RewardSummary = {
  rep: 800,
  pending_mp: 12,
  available_mp: 2,
  entries: [{
    id: 1,
    kind: "first_review",
    state: "recorded",
    rep_delta: 5,
    pending_mp_delta: 5,
    available_mp_delta: 0,
    requested_rep: 5,
    requested_mp: 5,
    created_at: "2026-11-26T09:00:00Z",
    reason: null,
    idea_id: null,
    review_id: null,
    adjusts_event_id: null,
  }, {
    id: 2,
    kind: "adjustment",
    state: "recorded",
    rep_delta: -2,
    pending_mp_delta: -3,
    available_mp_delta: 0,
    requested_rep: -2,
    requested_mp: -3,
    created_at: "2026-11-26T10:00:00Z",
    reason: "중복 적립 정정",
    idea_id: null,
    review_id: null,
    adjusts_event_id: 1,
  }],
};

test("운영 REP 등급의 모든 정책 경계", () => {
  expect([0, 99, 100, 299, 300, 799, 800, 1999, 2000].map(rewardTierFor)).toEqual([
    "Newcomer", "Newcomer", "Contributor", "Contributor", "Skilled", "Skilled", "Advanced", "Advanced", "Master",
  ]);
});

test("운영 프로필과 대시보드에 동일한 원장 요약과 정정 내역 표시", async ({page}) => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 계정 화면 전용 검사입니다.");
  await installBackendFixture(page);
  await page.route("**/api/auth/activity", route => route.fulfill({json:{helpful:0, reviews:[], rewards}}));
  await page.route("**/api/profile/me", route => route.fulfill({json:{
    profile:{id:fixtureUser.id, name:fixtureUser.displayName, bio:"", isPublic:true, reputationTier:"Advanced"},
    owner:true, email:fixtureUser.email, confirmed:true, ideas:[], reviews:[], rewards,
  }}));
  for (const path of ["/profile/me", "/dashboard"]) {
    await page.goto(path);
    const section = page.getByRole("region", {name:"REP·MP 보상"});
    await expect(section.getByText("Advanced · 800 REP", {exact:true})).toBeVisible();
    await expect(section.getByText("12 MP", {exact:true})).toBeVisible();
    await expect(section.getByText("2 MP", {exact:true})).toBeVisible();
    await expect(section.getByText("최초 유효 평가", {exact:true})).toBeVisible();
    await expect(section.getByText("중복 적립 정정", {exact:true})).toBeVisible();
    await expect(section.getByText("AI 품질 보상 · 미판정", {exact:true})).toBeVisible();
  }
});

test("공개 프로필은 등급만 표시하고 원장 미연결 상태에서는 잔액을 표시하지 않음", async ({page}) => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 계정 화면 전용 검사입니다.");
  await installBackendFixture(page);
  const profileId = "22222222-2222-4222-8222-222222222222";
  await page.route("**/api/profile/" + profileId, route => route.fulfill({json:{
    profile:{id:profileId, name:"공개 평가자", bio:"", isPublic:true, reputationTier:"Skilled"},
    owner:false, ideas:[], reviews:[],
  }}));
  await page.goto("/profile/" + profileId);
  await expect(page.getByText("평가자 등급 · Skilled", {exact:true})).toBeVisible();
  await expect(page.getByRole("region", {name:"REP·MP 보상"})).toHaveCount(0);

  await page.route("**/api/auth/activity", route => route.fulfill({json:{helpful:6, reviews:[], rewards:null}}));
  await page.goto("/dashboard");
  await expect(page.getByText("보상 내역을 불러올 수 없습니다.", {exact:true})).toBeVisible();
  await expect(page.getByText("작성한 평가 0건 · 받은 Helpful 6회", {exact:true})).toBeVisible();
  await expect(page.getByText("0 MP", {exact:true})).toHaveCount(0);
});
