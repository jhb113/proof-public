import { test, expect } from "@playwright/test";
import { reputationLevel, tierFor } from "../src/lib/reputation";

test("Reputation 등급의 모든 경계와 최고 등급", () => {
  for (const [rep, tier] of [[0,"New"],[99,"New"],[100,"Bronze"],[499,"Bronze"],[500,"Silver"],[1499,"Silver"],[1500,"Gold"],[2999,"Gold"],[3000,"Expert"],[4500,"Expert"]] as const) expect(tierFor(rep)).toBe(tier);
  expect(reputationLevel(99).remaining).toBe(1);
  expect(reputationLevel(100).remaining).toBe(400);
  expect(reputationLevel(2999).remaining).toBe(1);
  expect(reputationLevel(3000).next).toBeUndefined();
  expect(reputationLevel(3000).progress).toBe(100);
});

test("Helpful이 프로필과 IDEA에 반영되고 취소할 수 있다", async ({page}) => {
  await page.goto("/profile/seo-yuna");
  await expect(page.getByTestId("profile-tier")).toHaveText("Gold");
  await expect(page.getByTestId("profile-reputation")).toContainText("2,840");
  await expect(page.getByTestId("next-tier")).toContainText("160 REP");
  await expect(page.getByTestId("profile-helpful")).toHaveText("932");
  await expect(page.getByAltText("서유나 프로필 이미지")).toBeVisible();
  await page.locator(".profile-review").first().getByRole("button", {name:"도움이 됐어요 24"}).click();
  await expect(page.getByTestId("profile-reputation")).toContainText("2,845");
  await expect(page.getByTestId("next-tier")).toContainText("155 REP");
  await expect(page.getByTestId("profile-helpful")).toHaveText("933");
  await page.reload();
  await expect(page.getByTestId("profile-helpful")).toHaveText("933");
  await page.goto("/ideas/focus-timer");
  await expect(page.getByRole("button",{name:"도움이 됐어요 25"})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"도움이 됐어요 25"}).click();
  await page.goto("/profile/seo-yuna");
  await expect(page.getByTestId("profile-reputation")).toContainText("2,840");
  await expect(page.getByTestId("profile-helpful")).toHaveText("932");
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:"test-results/reputation-desktop.png",fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:"test-results/reputation-mobile.png",fullPage:true});
  await page.goto("/profile/me");
  await expect(page.getByTestId("profile-tier")).toHaveText("New");
  await expect(page.getByTestId("next-tier")).toContainText("100 REP");
  await expect(page.getByText("아직 작성한 평가가 없어요")).toBeVisible();
});
