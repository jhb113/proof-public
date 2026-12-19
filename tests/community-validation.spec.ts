import { expect, test } from "@playwright/test";
import type { CommunityValidation } from "../src/lib/ideas/community-validation";
import type { DatabaseIdea } from "../src/lib/ideas/types";
import { installBackendFixture } from "./helpers/backend-fixture";

const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const idea: DatabaseIdea = {
  id: "db-" + id, source: "database", authorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  title: "커뮤니티 검증 지표 테스트 아이디어", problem: "집계에서 이전 버전을 구분해야 합니다.",
  solution: "현재 공개 버전만 검증합니다.", description: "검증 가능한 수치를 표시합니다.",
  creator: "테스트 작성자", category: "생산성", image: "/project-fallback.svg",
  visibility: "published", registeredAt: "2026-11-01", updatedAt: "2026-11-01", version: 2,
  evaluations: 100, positive: 90, purchase: 70, deepReviews: 20, comments: 1, likes: 0, score: 95, eligible: true,
};
const validation: CommunityValidation = {
  idea_id: id, idea_version: 2, reviewers: 15, scored_reviews: 8,
  high_quality_reviews: 8, positive_intent_reviews: 6, purchase_percent: 40, quality_percent: null,
  status: "quality_pending", reason: "quality_unscored",
  badge_awarded: false, benefits_held: false, recheck_due_at: null,
};

test.describe("커뮤니티 검증 상세 (DB API fixture)", () => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 DB 화면 전용입니다.");

  test("현재 유효 평가 지표와 미채점 상태를 표시하고, 지표 충족시에도 배지를 발급하지 않음", async ({page}) => {
    await installBackendFixture(page, null);
    let metrics = validation;
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[idea],recentReviewIds:[]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews:[],validation:metrics}}));
    await page.goto("/ideas/" + idea.id);
    const panel = page.getByRole("complementary", {name:"커뮤니티 검증 지표"});
    await expect(panel.getByText("15명", {exact:true})).toBeVisible();
    await expect(panel.getByText("40%", {exact:true})).toBeVisible();
    await expect(panel.getByText("품질 미판정", {exact:true})).toBeVisible();
    await expect(panel).toContainText("유효 평가 15건 중 8건 채점");
    await expect(panel.getByText("미판정", {exact:true})).toBeVisible();
    await expect(page.getByText("Community Validated", {exact:true})).toHaveCount(0);
    await expect(page.getByRole("progressbar", {name:"Funding Score"})).toHaveCount(0);
    await expect(page.getByRole("heading", {name:"해결하려는 문제"})).toBeVisible();
    await expect(page.getByText(idea.problem, {exact:true})).toBeVisible();
    await expect(page.getByRole("button", {name:"아이디어 평가하기"})).toBeVisible();

    metrics = {...validation, scored_reviews:15, high_quality_reviews:9, quality_percent:60,
      status:"criteria_met", reason:"issuance_disabled"};
    await page.reload();
    await expect(panel.getByText("60%", {exact:true})).toBeVisible();
    await expect(panel.getByText("검증 기준 충족", {exact:true})).toBeVisible();
    await expect(panel.getByText(/긍정 구매·이용 의향 40% 이상을 충족했습니다/)).toBeVisible();

    metrics = {...metrics, status:"reverification", reason:"suspected_manipulation", benefits_held:true};
    await page.reload();
    await expect(panel.getByText("재검증 중", {exact:true})).toBeVisible();
    await expect(panel.getByText("검색·추천 혜택을 보류합니다.", {exact:true})).toBeVisible();
  });

  for (const {label, prices, median, count} of [
    {label: "짝수 응답에서 서로 다른 가운데 두 가격의 평균", prices: [10000, 2101, 0, 4800, 1000], median: "3,450.5원", count: 4},
    {label: "홀수 응답에서 가운데 가격", prices: [4800, 1000, 2101], median: "2,101원", count: 3},
  ]) {
    test(`적정 가격 중간값의 ${label}`, async ({page}) => {
      await installBackendFixture(page, null);
      await page.route("**/api/ideas", route => route.fulfill({json:{configured:true, ideas:[idea]}}));
      const reviews = prices.map((price, index) => ({
        id: `review-${index}`, ideaId: idea.id, author: `평가자 ${index + 1}`,
        needed: "필요함", purchase: "가격에 따라 고려", price, good: "활용 범위가 구체적이에요.",
        improve: "크기를 명시해 주세요.", helpfulCount: 0, marked: false, mine: false,
      }));
      await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews, validation}}));

      await page.goto("/ideas/" + idea.id);
      const summary = page.locator('[aria-label="평가자가 본 적정 가격"]');
      await expect(summary.locator("strong")).toHaveText(median);
      await expect(summary).toContainText(`응답 ${count}건`);
    });
  }

  test("공식 샘플은 체험 평가만 제공하고 이전 버전 지표는 표시하지 않음", async ({page}) => {
    await installBackendFixture(page, null);
    const sampleId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const sample: DatabaseIdea = {...idea, id:"db-"+sampleId, title:"공식 샘플의 체험 평가",
      sample:{slug:"sample",summary:"샘플 설명",targetAudience:"테스트 대상",developmentStage:"설계·디자인",allowReviews:true}};
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[idea,sample],recentReviewIds:[]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews:[], validation:
      route.request().url().includes(sampleId) ? {...validation, idea_id:sampleId, status:"sample_excluded", reason:"sample_practice",
        reviewers:0, scored_reviews:0, high_quality_reviews:0, positive_intent_reviews:0, purchase_percent:null, quality_percent:null}
        : {...validation, idea_version:1}
    }}));
    await page.goto("/ideas/" + sample.id);
    await expect(page.getByRole("heading", {name:sample.title})).toBeVisible();
    const panel = page.getByRole("complementary", {name:"커뮤니티 검증 지표"});
    await expect(panel.getByText("검증 대상 제외", {exact:true})).toBeVisible();
    await expect(panel.getByText("유효 평가자", {exact:true})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"아이디어 평가하기"})).toBeEnabled();
    await page.goto("/ideas/" + idea.id);
    await expect(panel.getByText("검증 지표를 확인할 수 없습니다.", {exact:true})).toBeVisible();
    await expect(panel.getByText("15명", {exact:true})).toHaveCount(0);
  });

  test("평가 제출 뒤 페이지를 새로고침하지 않아도 검증 지표 갱신", async ({page}) => {
    await installBackendFixture(page);
    let metrics: CommunityValidation = {...validation, reviewers:14, positive_intent_reviews:5, purchase_percent:35.71,
      status:"collecting_reviews", reason:"insufficient_reviewers"};
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[idea],recentReviewIds:[]}}));
    await page.route("**/api/ideas/*/reviews", route => {
      if (route.request().method() === "POST") {
        metrics = validation;
        return route.fulfill({status:201,json:{saved:true}});
      }
      return route.fulfill({json:{reviews:[],validation:metrics}});
    });
    await page.goto("/ideas/" + idea.id);
    const panel = page.getByRole("complementary", {name:"커뮤니티 검증 지표"});
    await expect(panel.getByText("14명", {exact:true})).toBeVisible();
    await expect(panel.getByText("평가 수집 중", {exact:true})).toBeVisible();
    await page.getByRole("button", {name:"아이디어 평가하기"}).click();
    await page.getByRole("radio", {name:"필요함",exact:true}).check();
    await page.getByRole("radio", {name:"구매/사용할 생각 있음",exact:true}).check();
    await page.getByLabel("적절한 가격").fill("15000");
    await page.getByLabel("좋은 점", {exact:true}).fill("현재 공개 버전을 확인할 수 있습니다.");
    await page.getByLabel("개선할 점", {exact:true}).fill("검증 조건별 설명을 더 확인하고 싶습니다.");
    await page.getByRole("button", {name:"평가 제출하기"}).click();
    await expect(panel.getByText("15명", {exact:true})).toBeVisible();
    await expect(panel.getByText("품질 미판정", {exact:true})).toBeVisible();
  });

  test("검증 지표 없음과 조회 실패를 구분하고 평가를 계속 표시", async ({page}) => {
    await installBackendFixture(page);
    let validationStatus = "not_found";
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true, ideas:[idea], recentReviewIds:[]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{validation:null, validationStatus, reviews:[{
      id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", ideaId:idea.id, author:"테스트 평가자",
      needed:"필요함", purchase:"가격에 따라 고려", price:0, good:"지표와 별개로 표시하는 평가입니다.",
      improve:"평가를 계속 읽을 수 있습니다.", helpfulCount:2, mine:false,
    }]}}));
    await page.goto("/ideas/" + idea.id);
    const panel = page.getByRole("complementary", {name:"커뮤니티 검증 지표"});
    await expect(panel.getByText("표시할 검증 지표가 없습니다.", {exact:true})).toBeVisible();
    await expect(page.getByText("지표와 별개로 표시하는 평가입니다.", {exact:true})).toBeVisible();
    await expect(page.getByRole("button", {name:"아이디어 평가하기"})).toBeEnabled();

    validationStatus = "unavailable";
    await page.reload();
    await expect(panel.getByText("검증 지표를 불러오지 못했습니다.", {exact:true})).toBeVisible();
    await expect(panel.getByText("표시할 검증 지표가 없습니다.", {exact:true})).toHaveCount(0);
    await expect(page.getByText("지표와 별개로 표시하는 평가입니다.", {exact:true})).toBeVisible();
    await expect(page.getByRole("button", {name:"아이디어 평가하기"})).toBeEnabled();
  });
});
