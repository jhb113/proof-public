import { installBackendFixture } from "./helpers/backend-fixture";
import { test, expect } from "@playwright/test";
import { evaluationMetrics } from "../src/lib/evaluation-metrics";

test("선택한 평가에 따라 Mock 집계가 증가 또는 감소한다", () => {
  const base = { evaluations: 100, purchase: 30, positive: 70 };
  expect(
    evaluationMetrics(base, [
      { needed: "필요함", purchase: "구매/사용할 생각 있음" },
    ]),
  ).toEqual({
    evaluations: 101,
    purchase: 30.69,
    positive: 70.3,
    score: 63.37,
  });
  const uncertain = evaluationMetrics(base, [
    { needed: "잘 모르겠음", purchase: "가격에 따라 고려" },
  ]);
  expect(uncertain).toEqual({
    evaluations: 101,
    purchase: 29.7,
    positive: 69.31,
    score: 62.67,
  });
  expect(
    evaluationMetrics(base, [
      { needed: "필요하지 않음", purchase: "사용하지 않을 것 같음" },
    ]),
  ).toEqual(uncertain);
});

test("평가 Dialog 입력 검증, 취소, 조건부 구매 제출과 즉시 반영", async ({
  page,
}) => {
  await page.goto("/ideas/orbit-desk");
  const score = page.getByRole("progressbar", {
    name: "Funding Score",
    exact: true,
  });
  await expect(score).toHaveAttribute("aria-valuenow", "91.2");
  await page.getByRole("button", { name: "아이디어 평가하기" }).click();
  await expect(page.getByRole("radio")).toHaveCount(6);
  await page.getByRole("button", { name: "평가 제출하기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(score).toHaveAttribute("aria-valuenow", "91.2");
  await page.getByRole("button", { name: "아이디어 평가하기" }).click();
  await page.getByRole("radio", { name: "필요하지 않음", exact: true }).check();
  await page
    .getByRole("radio", { name: "가격에 따라 고려", exact: true })
    .check();
  await page.getByLabel("적절한 가격").fill("49000");
  await page
    .getByLabel("좋은 점", { exact: true })
    .fill("책상 위 공간을 효율적으로 사용할 수 있어요.");
  await page
    .getByLabel("개선할 점", { exact: true })
    .fill("가격이 낮아지면 구매를 고려할 수 있을 것 같습니다.");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: "test-results/evaluation-dialog-final.png" });
  await page.getByRole("button", { name: "평가 제출하기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(score).toHaveAttribute("aria-valuenow", "90.99");
  const qualification = page.getByRole("complementary", {name:"펀딩까지 얼마나 남았을까요?"});
  await expect(qualification.locator(".qualification-condition").filter({hasText:"평가자"})).toContainText("287명");
  await expect(qualification.locator(".qualification-condition").filter({hasText:"구매 의향"})).toContainText("83.71%");
  await expect(page.locator(".evidence-review").first()).toContainText(
    "가격에 따라 고려",
  );
  await page.reload();
  await expect(score).toHaveAttribute("aria-valuenow", "90.99");
});
import {
  getDemoIdeaConditions,
  meetsDemoIdeaConditions,
} from "../src/lib/idea-validation";

test("데모 검증 기준의 네 조건 경계값", () => {
  const passing = {
    evaluations: 100,
    positive: 70,
    purchase: 20,
    deepReviews: 15,
  };
  expect(meetsDemoIdeaConditions(passing)).toBe(true);
  for (const key of [
    "evaluations",
    "positive",
    "purchase",
    "deepReviews",
  ] as const) {
    const failing = { ...passing, [key]: passing[key] - 1 };
    expect(meetsDemoIdeaConditions(failing)).toBe(false);
    expect(getDemoIdeaConditions(failing).filter((c) => !c.complete)).toHaveLength(
      1,
    );
  }
});

test("IDEA 검증 조건과 심층 평가 Dialog가 연동된다", async ({ page }) => {
  await page.goto("/ideas/quiet-keyboard");
  const qualification = page.getByRole("complementary", {
    name: "펀딩까지 얼마나 남았을까요?",
  });
  await expect(qualification.getByText("3 / 4 달성")).toBeVisible();
  await expect(
    qualification.getByRole("progressbar", {
      name: "Funding Score",
      exact: true,
    }),
  ).toHaveAttribute("aria-valuenow", "87.6");
  const deep = qualification
    .locator(".qualification-condition")
    .filter({ hasText: "심층 평가" });
  await expect(deep).toContainText("9건 / 15건");
  await expect(deep).toContainText("미달");
  await expect(
    page.getByRole("button", { name: "리워드 펀딩 시작하기" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "리워드 펀딩 시작하기" }).click();
  await expect(page.getByRole("button", {name:"펀딩 전환 신청 완료"})).toBeDisabled();
  await expect(
    page.getByRole("heading", { name: "커뮤니티 평가 및 피드백" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "아이디어 평가하기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("심층 평가로 작성하기").check();
  await page
    .getByLabel("좋은 점", { exact: true })
    .fill(
      "조용한 사무실에서 일할 때 소리가 작으면 동료에게 방해가 되지 않아서 유용할 것 같습니다. 키감도 유지된다면 집에서도 쓰고 싶어요.",
    );
  await page
    .getByLabel("개선할 점", { exact: true })
    .fill(
      "일반 키보드와 비교한 소음 측정값과 실제 타건 영상을 보여주면 좋겠습니다. 오래 사용했을 때 소음이 커지는지도 확인해주세요.",
    );
  await page.getByRole("radio", { name: "필요함", exact: true }).check();
  await page
    .getByRole("radio", { name: "구매/사용할 생각 있음", exact: true })
    .check();
  await page.getByLabel("적절한 가격").fill("89000");
  await page.getByRole("button", { name: "평가 제출하기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(deep).toContainText("10건 / 15건");
  await expect(
    page.getByRole("button", { name: "평가를 남겼어요" }),
  ).toBeDisabled();
  await page.reload();
  await expect(deep).toContainText("10건 / 15건");
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.locator(".idea-concept img").evaluate(async (image) => {
    if (image instanceof HTMLImageElement) await image.decode();
  });
  await page.screenshot({
    path: "test-results/idea-evidence-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/idea-evidence-mobile.png",
    fullPage: true,
  });
});

test("아이디어 등록, 평가, 저장, 대시보드 흐름", async ({ page }) => {
  await installBackendFixture(page); // Auth response fixture; real RLS is a separate connected test.
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/ideas/new");
  await page.getByLabel("아이디어 이름").fill("테스트용 소음 없는 집중 도구");
  await page.getByLabel("한 줄 소개").fill("소리 없이 집중 시간을 확인하는 도구");
  await page.getByLabel("대상 사용자").fill("공유 오피스에서 집중하는 사람");
  await page
    .getByLabel("어떤 불편을 해결하나요?")
    .fill("공유 오피스에서 알림 소리 때문에 집중하기 어렵습니다.");
  await page
    .getByLabel("어떻게 해결할 수 있나요?")
    .fill("빛으로만 집중 시간을 알려주는 작은 도구를 만듭니다.");
  await page.getByRole("button", { name: "아이디어 공개하기" }).click();
  await expect(
    page.getByRole("heading", { name: "테스트용 소음 없는 집중 도구" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "아이디어 평가하기" })).toBeDisabled();
  await expect(page.getByText("자신의 아이디어는 평가할 수 없습니다.")).toBeVisible();
  await page.goto("/ideas/orbit-desk");
  await page.getByRole("button", { name: "아이디어 평가하기" }).click();
  await page.getByRole("radio", { name: "필요함", exact: true }).check();
  await page
    .getByRole("radio", { name: "구매/사용할 생각 있음", exact: true })
    .check();
  await page.getByLabel("적절한 가격").fill("29000");
  await page
    .getByLabel("좋은 점", { exact: true })
    .fill("소음 없이 사용할 수 있는 방식이 유용합니다.");
  await page
    .getByLabel("개선할 점", { exact: true })
    .fill("밝기 조절 기능이 추가되면 좋겠습니다.");
  await page.getByRole("button", { name: "평가 제출하기" }).click();
  await expect(
    page.getByRole("button", { name: "평가를 남겼어요" }),
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "평가를 남겼어요" }),
  ).toBeDisabled();
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "테스트용 소음 없는 집중 도구" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "내 평가" }).click();
  await expect(page.getByText("작성 완료 · +10 REP")).toBeVisible();
  expect(errors).toEqual([]);
});

test("펀딩 리워드 선택, 참여와 직접 신청", async ({ page }) => {
  await page.goto("/funding/orbit-desk");
  await expect(
    page.getByText("Community Validated", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "이 프로젝트 펀딩하기" }).click();
  await page.getByLabel("체험용 참여임을 확인했습니다.").check();
  await page.getByRole("button", { name: "펀딩 참여 완료하기" }).click();
  await expect(
    page.getByRole("heading", { name: "38,699,000원" }),
  ).toBeVisible();
  await page.goto("/dashboard");
  await page.getByRole("tab", { name: "참여한 펀딩" }).click();
  await expect(
    page.getByText("슈퍼 얼리버드 · 59,000원 · 체험 참여 완료"),
  ).toBeVisible();
  await page.goto("/funding");
  await page.getByRole("button", { name: "직접 펀딩 신청" }).click();
  await page.getByLabel("프로젝트 이름").fill("테스트 시제품 프로젝트");
  await page
    .getByLabel("제품 소개")
    .fill("실제로 작동하는 첫 번째 시제품을 완성했으며 양산을 준비합니다.");
  await page.getByLabel("제품 또는 시제품을 보유하고 있습니다.").check();
  await page.getByRole("button", { name: "펀딩 심사 신청하기" }).click();
  await page.getByRole("tab", { name: "펀딩 신청" }).click();
  await expect(
    page.getByText("직접 신청 · 테스트 시제품 프로젝트"),
  ).toBeVisible();
});

test("필터, Helpful, 자격 신청, 페이지와 반응형", async ({ page }) => {
  await page.goto("/ideas");
  await page.getByRole("textbox", {name:"아이디어 검색", exact:true}).fill("없는결과123");
  await expect(page.getByText("검색 결과가 없어요")).toBeVisible();
  await page.getByRole("button", { name: "필터 초기화" }).click();
  await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(13);
  await page.goto("/ideas/focus-timer");
  await page.getByRole("button", { name: "도움이 됐어요 24" }).click();
  await expect(
    page.getByRole("button", { name: "도움이 됐어요 25" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "리워드 펀딩 시작하기" }).click();
  await expect(
    page.getByRole("button", { name: "펀딩 전환 신청 완료" }),
  ).toBeDisabled();
  for (const route of [
    "/",
    "/ideas",
    "/funding",
    "/ideas/new",
    "/ideas/focus-timer",
    "/funding/orbit-desk",
    "/profile/seo-yuna",
    "/dashboard",
    "/investors",
    "/investors/orbit-desk",
  ]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await page.goto("/");
  await page.screenshot({
    path: "test-results/proof-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "test-results/proof-desktop.png",
    fullPage: true,
  });
});

test("홈에서 다섯 가지 프로젝트 목록을 바로 탐색", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const sections = page.locator(".discovery-shelf");
  await expect(sections.locator("h2")).toHaveText([
    "Trending Ideas",
    "Almost Validated",
    "Popular Funding",
    "Projects for Acquisition",
    "Seeking Investment",
  ]);
  await expect(page.locator(".home-intro")).toHaveCount(0);
  for (const [index, section] of (await sections.all()).entries()) {
    await expect(section.locator(".project-card")).toHaveCount(index >= 3 ? 3 : 4);
  }
  const firstCard = await sections
    .first()
    .locator(".project-card")
    .first()
    .boundingBox();
  expect(firstCard!.y).toBeLessThan(300);
  const near = page.getByRole("region", { name: "Almost Validated" });
  await expect(near.locator(".eligible")).toHaveCount(0);
  await expect(near.locator(".readiness-note")).toHaveCount(4);
  await sections.first().locator(".card-body h3").first().click();
  await expect(page).toHaveURL(/\/ideas\/.+/);
  await expect(
    page.getByRole("button", { name: "아이디어 평가하기" }),
  ).toBeVisible();
  await page.goto("/");
  await expect(page.locator(".discovery-shelf")).toHaveCount(5);
  await page.locator("img").evaluateAll((images) =>
    images.forEach((image) => {
      if (image instanceof HTMLImageElement) image.loading = "eager";
    }),
  );
  await expect
    .poll(() =>
      page
        .locator("img")
        .evaluateAll((images) =>
          images.every(
            (image) =>
              image instanceof HTMLImageElement &&
              image.complete &&
              image.naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results/discovery-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCard = await page.locator(".project-card").first().boundingBox();
  expect(mobileCard!.y).toBeLessThan(300);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/discovery-mobile.png",
    fullPage: true,
  });
});
