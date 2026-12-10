import {expect,test,type Page} from "@playwright/test";
import {installBackendFixture} from "./helpers/backend-fixture";

const id = "db-dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const input = {needed:"필요함",purchase:"구매/사용할 생각 있음",price:1000,good:"구체적인 문제를 해결하는 도구예요.",improve:"사용 방법을 더 자세히 알려주세요."};

async function submitReview(page: Page, reward: unknown) {
  const fixture = await installBackendFixture(page);
  fixture.ideas.push({id,source:"database",authorId:"another-user",creator:"창작자",title:"보상 표시 테스트",problem:"문제입니다",solution:"해결 방법입니다",visibility:"published",updatedAt:"2026-12-01",registeredAt:"2026-12-01",category:"생산성",description:"보상 표시 테스트",image:"/images/photo-1497215728101-856f4ea42174.jpg",evaluations:0,purchase:0,positive:0,likes:0,comments:0,deepReviews:0,score:0,eligible:false});
  await page.route("**/api/ideas/*/reviews", route => route.request().method() === "GET"
    ? route.fulfill({json:{reviews:[]}})
    : route.fulfill({status:201,json:{saved:true,reward}}));
  await page.goto("/ideas/" + id);
  await page.getByRole("button",{name:"아이디어 평가하기"}).click();
  await page.getByRole("radio",{name:input.needed,exact:true}).check();
  await page.getByRole("radio",{name:input.purchase}).check();
  await page.getByLabel("적절한 가격 (원)").fill(String(input.price));
  await page.getByLabel("좋은 점").fill(input.good);
  await page.getByLabel("개선할 점").fill(input.improve);
  await page.getByRole("button",{name:"평가 제출하기"}).click();
}

test.describe("평가 직후 보상 표시 (API fixture)", () => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 DB 화면 전용입니다.");

  test("서버가 적립한 만큼 +P가 나타났다가 계정 메뉴로 날아간다", async ({page}) => {
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.setViewportSize({width:1280, height:800});
    await submitReview(page, {rep:5,mp:5,capped:false});
    const burst = page.locator(".reward-burst");
    await expect(burst).toContainText("+5P");
    await expect(burst).toContainText("활동 점수 +5");
    const account = page.locator(".stitch-account");
    await expect(account).toHaveClass(/reward-target-pulse/, {timeout:4000});
    await expect(burst).toHaveCount(0);
    await expect(account).not.toHaveClass(/reward-target-pulse/, {timeout:2000});
  });

  test("움직임 줄이기 설정에서는 날아가지 않고 제자리에서만 보인다", async ({page}) => {
    await page.emulateMedia({reducedMotion:"reduce"});
    await submitReview(page, {rep:5,mp:5,capped:false});
    await expect(page.locator(".reward-burst")).toContainText("+5P");
    await expect(page.locator(".reward-burst")).toHaveCount(0, {timeout:4000});
    await expect(page.locator(".reward-target-pulse")).toHaveCount(0);
  });

  test("하루 한도에 걸리면 애니메이션 대신 안내만 한다", async ({page}) => {
    await submitReview(page, {rep:0,mp:0,capped:true});
    await expect(page.getByText("오늘 적립 한도를 채워서")).toBeVisible();
    await expect(page.locator(".reward-burst")).toHaveCount(0);
  });

  test("보상이 없으면 저장 안내만 한다", async ({page}) => {
    await submitReview(page, null);
    await expect(page.getByText("평가를 저장했어요.")).toBeVisible();
    await expect(page.locator(".reward-burst")).toHaveCount(0);
  });
});
