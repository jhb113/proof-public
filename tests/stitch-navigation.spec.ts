import { expect, test } from "@playwright/test";
import { installBackendFixture } from "./helpers/backend-fixture";

test("Stitch shared navigation stays reachable at supported widths", async ({page}) => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 DB 화면 전용입니다.");
  await installBackendFixture(page);
  for (const width of [1440, 1024, 390, 360]) {
    await page.setViewportSize({width, height:900});
    const navigation = page.getByRole("navigation", {name:width < 768 ? "하단 메뉴" : "주 메뉴"});
    await page.goto("/");
    await expect(navigation.getByRole("link", {name:"아이디어", exact:true})).toBeVisible();
    await expect(navigation.locator("[aria-current]")).toHaveCount(0);
    await page.goto("/ideas");
    await expect(navigation.getByRole("link", {name:"아이디어", exact:true})).toHaveAttribute("aria-current", "location");
    await expect(page.getByRole("link", {name:"아이디어 올리기"})).toHaveAttribute("href", "/ideas/new");
    await expect(page.getByRole("region", {name:"등록 아이디어"})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width < 768) {
      // Every bottom-bar link sits on one row.
      const rows = await navigation.getByRole("link").evaluateAll(links => new Set(links.map(link => Math.round(link.getBoundingClientRect().top))).size);
      expect(rows).toBe(1);
    }
  }

  const menu = page.getByRole("button", {name:"메뉴 열기"});
  await menu.click();
  const desktopNavigation = page.getByRole("navigation", {name:"주 메뉴"});
  const funding = desktopNavigation.getByRole("link", {name:"펀딩", exact:true});
  await expect(funding).toBeVisible();
  await expect(desktopNavigation.getByRole("link", {name:"거래소", exact:true})).toBeVisible();
  await funding.focus();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(desktopNavigation).not.toBeVisible();

  const mobileNavigation = page.getByRole("navigation", {name:"하단 메뉴"});
  await mobileNavigation.getByRole("link", {name:"펀딩", exact:true}).click();
  await expect(page).toHaveURL(/\/funding$/);
  await expect(mobileNavigation.getByRole("link", {name:"펀딩", exact:true})).toHaveAttribute("aria-current", "location");
});
