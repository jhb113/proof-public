import { expect, test } from "@playwright/test";
import { rewardTierFor, type RewardSummary } from "../src/lib/rewards";
import { fixtureUser, installBackendFixture } from "./helpers/backend-fixture";

const firstReview: RewardSummary["entries"][number] = {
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
  idea_id: "11111111-1111-4111-8111-111111111111",
  review_id: "11111111-1111-4111-8111-111111111121",
  adjusts_event_id: null,
};
const rewards: RewardSummary = {
  rep: 38,
  pending_mp: 37,
  available_mp: 0,
  usable_mp: 25,
  entries: [{
    ...firstReview,
    id: 10,
    kind: "adjustment",
    rep_delta: -2,
    pending_mp_delta: -3,
    requested_rep: 0,
    requested_mp: 0,
    created_at: "2026-11-26T10:00:00Z",
    reason: "중복 적립 정정",
    adjusts_event_id: 1,
  }, {
    ...firstReview,
    id: 9,
    state: "cap_pending",
    rep_delta: 0,
    pending_mp_delta: 0,
    created_at: "2026-11-26T09:30:00Z",
    idea_id: "11111111-1111-4111-8111-111111111119",
    review_id: "11111111-1111-4111-8111-111111111129",
  }, ...Array.from({length:8}, (_, index) => ({
    ...firstReview,
    id: 8 - index,
    idea_id: "11111111-1111-4111-8111-11111111111" + (8 - index),
    review_id: "11111111-1111-4111-8111-11111111112" + (8 - index),
  }))],
};

test("운영 REP 등급의 모든 정책 경계", () => {
  expect([0, 99, 100, 299, 300, 799, 800, 1999, 2000].map(rewardTierFor)).toEqual([
    "Newcomer", "Newcomer", "Contributor", "Contributor", "Skilled", "Skilled", "Advanced", "Advanced", "Master",
  ]);
});

test("프로필과 대시보드에 잠정 원장·미적립·미제공 상태 표시 (API fixture)", async ({page}) => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 계정 화면 전용 검사입니다.");
  await installBackendFixture(page);
  await page.route("**/api/auth/activity", route => route.fulfill({json:{helpful:0, reviews:[], rewards}}));
  await page.route("**/api/profile/me", route => route.fulfill({json:{
    profile:{id:fixtureUser.id, name:fixtureUser.displayName, bio:"", isPublic:true, reputationTier:"Newcomer"},
    owner:true, email:fixtureUser.email, confirmed:true, ideas:[], reviews:[], rewards,
  }}));
  for (const path of ["/profile/me", "/dashboard"]) {
    await page.goto(path);
    if (path === "/dashboard") await page.getByRole("tab", {name:"활동 점수 · 포인트 내역"}).click();
    const section = page.getByRole("region", {name:"활동 점수·포인트 보상"});
    await expect(section.getByText("새싹 · 활동 점수 38점", {exact:true})).toBeVisible();
    await expect(section.getByText("37P", {exact:true})).toBeVisible();
    await expect(section.getByText("25P", {exact:true})).toBeVisible();
    await expect(section.getByText("일일 한도 초과로 미적립 · 이월 없음", {exact:true})).toBeVisible();
    await expect(section.getByText(/적립 기능이 시작되기 전에 남긴 평가/)).toBeVisible();
    await expect(section.getByText("중복 적립 정정", {exact:true})).toBeVisible();
    await expect(section.getByText("AI 품질 보상 · 아직 없음 (평가가 75점 이상이면 활동 점수 +10·포인트 +10P)", {exact:true})).toBeVisible();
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
  await expect(page.getByRole("region", {name:"활동 점수·포인트 보상"})).toHaveCount(0);

  await page.route("**/api/auth/activity", route => route.fulfill({json:{helpful:6, reviews:[], rewards:null}}));
  await page.goto("/dashboard");
  await page.getByRole("tab", {name:"활동 점수 · 포인트 내역"}).click();
  await expect(page.getByText("보상 내역을 불러올 수 없습니다.", {exact:true})).toBeVisible();
  await page.getByRole("tab", {name:"내가 평가한 프로젝트"}).click();
  await expect(page.getByText("작성한 평가 0건 · 받은 ‘도움돼요’ 6회", {exact:true})).toBeVisible();
  await expect(page.getByText("0P", {exact:true})).toHaveCount(0);
});
