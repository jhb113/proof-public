import { expect, test } from "@playwright/test";
import { installBackendFixture } from "./helpers/backend-fixture";

test("모바일 홈 검색과 카테고리에서 IDEA 상세·평가로 이동", async ({ page }) => {
  await installBackendFixture(page, null);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("textbox", { name: "아이디어 검색" }).fill("모듈형 데스크");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page).toHaveURL(/\/ideas\?q=/);
  await expect(page.locator("[data-stitch-idea-card]")).toHaveCount(1);
  await page.locator("[data-stitch-idea-card]").getByRole("heading").click();
  await page.getByRole("link", { name: "검증과 평가 보기" }).click();
  await expect(page.getByRole("button", { name: "아이디어 평가하기" })).toBeVisible();
  await page.goto("/");
  await page.getByRole("navigation", { name: "분야별 아이디어" }).getByRole("link", { name: "푸드" }).click();
  await expect(page.getByRole("button", { name: "푸드" })).toHaveAttribute("aria-pressed", "true");
});

test("모바일 리워드 선택과 취소는 Mock 후원 내역을 만들지 않는다", async ({ page }) => {
  await installBackendFixture(page, null);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/funding/orbit-desk");
  await page.getByRole("link", { name: "리워드 보기" }).click();
  await page.locator(".reward-option").nth(1).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("DEMO / 실제 결제 없음")).toBeVisible();
  await expect(dialog.getByLabel("리워드")).toHaveValue("orbit-duo");
  await dialog.getByRole("button", { name: "선택 취소" }).click();
  await expect(dialog).toHaveCount(0);
  const pledges = await page.evaluate(() => JSON.parse(localStorage.getItem("proof-v1") || "{}").pledges ?? []);
  expect(pledges).toEqual([]);
});
