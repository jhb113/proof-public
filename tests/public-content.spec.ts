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

  test("흐름 띠를 누르면 그 단계의 아이디어만 남고, 다시 누르면 풀린다", async ({ page }) => {
    await installBackendFixture(page);
    const validated = {...baseIdea,id:"db-ffffffff-ffff-4fff-8fff-ffffffffffff",title:"검증을 마친 접이식 선반",validated:true,validationReviewers:18};
    const collecting = {...baseIdea,title:"평가를 모으는 충전 도구",validationReviewers:4};
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[collecting,validated],recentReviewIds:[]}}));
    await page.goto("/");
    const flow = page.getByRole("navigation",{name:"아이디어 흐름"});
    const done = flow.getByRole("button",{name:/검증 완료/});
    await expect(done).toContainText("1");
    await done.click();
    await expect(done).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(1);
    await expect(page.locator("[data-stitch-idea-card]")).toContainText(validated.title);
    await flow.getByRole("button",{name:/평가 중/}).click();
    await expect(page.locator("[data-stitch-idea-card]")).toContainText(collecting.title);
    await expect(done).toHaveAttribute("aria-pressed","false");
    await flow.getByRole("button",{name:/평가 중/}).click();
    await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(2);
    await page.goto("/?stage=validated");
    await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(1);
  });

  test("공개 DB IDEA만 발견되며 로컬 기록과 초안은 노출되지 않는다", async ({ page }) => {
    await installBackendFixture(page);
    const original = JSON.stringify({ideas:[{...baseIdea,id:"old-idea",title:"로컬 보관 아이디어"}],reviews:[],likes:[],helpful:[],pledges:[],applications:[]});
    await page.addInitScript(value => localStorage.setItem("proof-v1",value), original);
    const draft = {...baseIdea,id:"db-dddddddd-dddd-4ddd-8ddd-dddddddddddd",title:"작성자 전용 초안",visibility:"draft"};
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[baseIdea,draft],recentReviewIds:[baseIdea.id]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews:[]}}));
    await page.route("**/api/auth/activity", route => route.fulfill({json:{reviews:[],helpful:0,reputation:0}}));
    // Home is the ideas page: flow strip on top, then the same list.
    await page.goto("/");
    await expect(page.getByRole("heading",{level:1,name:"아이디어 탐색"})).toBeAttached();
    await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
    await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(1);
    await expect(page.getByRole("region",{name:"최근 커뮤니티 평가"})).toContainText(baseIdea.title);
    await expect(page.getByText(draft.title)).toHaveCount(0);
    await expect(page.getByText("Trending Ideas")).toHaveCount(0);
    await page.goto("/ideas");
    await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(1);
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

  test("공개 DB 샘플은 체험 평가를 안내하고 평가 버튼을 제공한다", async ({ page }) => {
    await installBackendFixture(page, null);
    const sample = {...baseIdea,id:"db-eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",title:"정리하기 쉬운 샘플 가방",
      evaluations:0, sample:{slug:"sample-bag",summary:"필요한 물건을 한눈에 찾는 가방입니다.",
      targetAudience:"여러 도구를 챙기는 사용자",developmentStage:"설계·디자인",allowReviews:true}};
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[sample,baseIdea],recentReviewIds:[]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews:[]}}));
    await page.goto("/");
    await expect(page.getByRole("region",{name:"주목할 아이디어"})).toContainText(baseIdea.title);
    await expect(page.getByRole("region",{name:"최근 커뮤니티 평가"})).toHaveCount(0);
    await expect(page.getByRole("link",{name:"아이디어 올리기",exact:true})).toBeVisible();
    await expect(page.locator("[data-stitch-idea-card]").filter({hasText:sample.title})).toHaveCount(1);
    await page.goto("/ideas");
    const row = page.locator("[data-stitch-idea-card]").filter({hasText:sample.title});
    await expect(row.getByText("샘플 프로젝트")).toBeVisible();
    await row.getByRole("heading").click();
    await expect(page).toHaveURL(new RegExp("/ideas/" + sample.id + "$"));
    await page.reload();
    await expect(page.getByText(sample.sample.targetAudience)).toBeVisible();
    await expect(page.getByText(sample.sample.developmentStage)).toBeVisible();
    await expect(page.getByRole("button",{name:"평가하기"})).toBeEnabled();
    await expect(page.getByText(/체험 평가 · 이 프로젝트의 평가와 ‘도움돼요’/)).toBeVisible();
    await expect(page.getByRole("progressbar",{name:"Funding Score"})).toHaveCount(0);
  });

  test("모바일에서 대표 이미지를 눌러 상세로 이동하고 진행 단계는 펼쳐 볼 수 있다", async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await installBackendFixture(page, null);
    await page.route("**/api/ideas", route => route.fulfill({json:{configured:true,ideas:[baseIdea],recentReviewIds:[]}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json:{reviews:[],validationStatus:"not_found"}}));
    await page.goto("/");
    const featured = page.getByRole("region", {name:"주목할 아이디어"});
    const meter = featured.getByRole("progressbar", {name:"긍정 구매 및 사용 의향"});
    await expect(meter).toBeVisible();
    await expect(meter).toHaveAttribute("value", String(baseIdea.purchase));
    const media = featured.locator(".stitch-spotlight-media");
    await expect(media).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const imageBox = await media.boundingBox();
    expect(imageBox).not.toBeNull();
    await page.mouse.click(imageBox!.x + imageBox!.width / 2, imageBox!.y + imageBox!.height / 2);
    await expect(page.getByRole("heading", {name:baseIdea.title,level:1})).toBeVisible();
    await expect(page).toHaveURL(new RegExp("/ideas/" + baseIdea.id + "$"));
    const stages = page.getByRole("region", {name:"이 아이디어의 진행 단계"});
    await expect(stages).toBeHidden();
    await page.getByText("진행 단계", {exact:true}).click();
    await expect(stages).toBeVisible();
  });

  test("빈 공개 목록과 이전 데모 경로에 예시 콘텐츠가 노출되지 않는다", async ({ page }) => {
    await installBackendFixture(page, null);
    await page.route("**/api/funding", route => route.fulfill({json:{configured:true, ready:true, campaigns:[]}}));
    await page.route("**/api/market", route => route.fulfill({json:{listings:[], eligible:[], signedIn:false, viewerId:null}}));
    await page.route("**/api/investor-projects", route => route.fulfill({json:{projects:[], eligible:[], signedIn:false, viewerId:null}}));

    for (const [path, heading] of [
      ["/ideas", "아직 공개된 아이디어가 없습니다"],
      ["/funding", "공개된 펀딩이 아직 없습니다"],
      ["/marketplace", "판매 중인 프로젝트가 없습니다"],
      ["/investors", "소개 중인 프로젝트가 없습니다"],
    ]) {
      await page.goto(path);
      await expect(page.getByText(heading, {exact:true})).toBeVisible();
      await expect(page.locator(".project-card, .funding-campaign-card, [data-stitch-idea-card]")).toHaveCount(0);
    }

    for (const path of ["/marketplace/focus-timer", "/marketplace/focus-timer/offers"]) {
      await page.goto(path);
      await expect(page.getByText(/준비 중입니다/)).toBeVisible();
      await expect(page.locator(".project-card")).toHaveCount(0);
    }
    // Demo FUNDING slugs are not public DB campaigns.
    await page.goto("/funding/orbit-desk");
    await expect(page.getByText("프로젝트를 찾을 수 없어요",{exact:true})).toBeVisible();
    await expect(page.locator(".project-card, .funding-campaign-card")).toHaveCount(0);
  });
});
