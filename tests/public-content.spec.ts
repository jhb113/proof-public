import { expect, test } from "@playwright/test";
import { installBackendFixture, fixtureUser } from "./helpers/backend-fixture";
import type { DatabaseIdea } from "../src/lib/ideas/types";

const baseIdea: DatabaseIdea = {
  id: "db-cccccccc-cccc-4ccc-8ccc-cccccccccccc", source: "database", authorId: fixtureUser.id,
  title: "DB에서 공개한 충전 도구", problem: "충전 단자 위치를 알기 어렵습니다.", solution: "촉각 표시를 넣습니다.",
  description: "촉각으로 단자를 찾는 아이디어", creator: fixtureUser.displayName, category: "생산성",
  visibility: "published", registeredAt: "2026-11-16", updatedAt: "2026-11-16",
  image: "/project-fallback.svg", evaluations: 3, positive: 67, purchase: 33, deepReviews: 1,
  likes: 0, comments: 3, score: 95, eligible: true,
};

test.describe("공개 DB 화면", () => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "개발 데모 실행과 별도로 검증합니다.");

  test("공개 DB IDEA만 발견되며 로컬 기록과 초안은 노출되지 않는다", async ({ page }) => {
    await installBackendFixture(page);
    const original = JSON.stringify({ideas:[{...baseIdea,id:"old-idea",title:"로컬 보관 아이디어"}],reviews:[],likes:[],helpful:[],pledges:[],applications:[]});
    await page.addInitScript(value => localStorage.setItem("proof-v1",value), original);
    const draft = {...baseIdea,id:"db-dddddddd-dddd-4ddd-8ddd-dddddddddddd",title:"작성자 전용 초안",visibility:"draft"};
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[baseIdea,draft],recentReviewIds:[baseIdea.id]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews:[]}}));
    await page.route("**/api/auth/activity", route => route.fulfill({json:{reviews:[],helpful:0,reputation:0}}));
    await page.goto("/");
    for (const name of ["새로 공개된 아이디어","평가가 많이 모인 아이디어","최근 평가된 아이디어"])
      await expect(page.getByRole("region",{name})).toContainText(baseIdea.title);
    await expect(page.getByText("Trending Ideas")).toHaveCount(0);
    await page.goto("/ideas");
    await expect(page.locator(".idea-card")).toHaveCount(1);
    await expect(page.getByText(draft.title)).toHaveCount(0);
    await expect(page.getByText("로컬 보관 아이디어")).toHaveCount(0);
    await page.getByRole("heading",{name:baseIdea.title}).click();
    await expect(page.getByRole("heading",{name:baseIdea.title})).toBeVisible();
    await expect(page.getByRole("progressbar",{name:"Funding Score"})).toHaveCount(0);
    await expect(page.getByText("Community Validated")).toHaveCount(0);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading",{name:draft.title})).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("proof-v1"))).toBe(original);
  });

  test("비어 있는 공개 목록과 준비 중인 거래 경로에 예시 콘텐츠가 없다", async ({ page }) => {
    await installBackendFixture(page,null);
    await page.goto("/ideas");
    await expect(page.getByText("아직 공개된 아이디어가 없습니다",{exact:true})).toBeVisible();
    for (const path of ["/funding","/funding/orbit-desk","/marketplace/focus-timer","/marketplace/focus-timer/offers","/investors","/profile/seo-yuna"]) {
      await page.goto(path);
      await expect(page.getByText(/준비 중입니다/)).toBeVisible();
      await expect(page.locator(".project-card")).toHaveCount(0);
    }
  });
});
