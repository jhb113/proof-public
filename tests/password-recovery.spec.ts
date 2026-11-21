import { test, expect } from "@playwright/test";
import { issueRecovery, validRecovery, recoveryLifetime, issueRecoveryWait, recoveryWait, issuePkce, readPkce, recoveryPause } from "../src/lib/auth/recovery";
import { installBackendFixture } from "./helpers/backend-fixture";

test("복구 증명은 만료·변조·다른 계정·다른 세션을 거부한다", () => {
  const previous = process.env.PROOF_RECOVERY_SECRET;
  process.env.PROOF_RECOVERY_SECRET = "test-only-recovery-secret-32-characters-minimum";
  try {
    const now = Date.now(); const value = issueRecovery("a", "session-a", now);
    expect(validRecovery(value, "a", "session-a", now)).toBe(true);
    expect(validRecovery(value, "b", "session-a", now)).toBe(false);
    expect(validRecovery(value, "a", "session-b", now)).toBe(false);
    expect(validRecovery(value + "x", "a", "session-a", now)).toBe(false);
    expect(validRecovery(value, "a", "session-a", now + recoveryLifetime * 1000)).toBe(false);
    expect(validRecovery(undefined, "a", "session-a", now)).toBe(false);
    const wait = issueRecoveryWait(60, now);
    expect(recoveryWait(wait, now)).toBe(60);
    expect(recoveryWait(wait + "x", now)).toBe(0);
    expect(recoveryWait(wait, now + 60000)).toBe(0);
    const state = [{ name: "sb-test-auth-token-flow-test_flow-code-verifier", value: "test-only-verifier" }];
    const signed = issuePkce("test_flow",state,now);
    expect(readPkce(signed,"test_flow",now)).toEqual(state);
    expect(readPkce(signed,"other_flow",now)).toEqual([]);
    expect(readPkce(signed + "x","test_flow",now)).toEqual([]);
    expect(readPkce(signed,"test_flow",now+3600000)).toEqual([]);
  } finally { if (previous === undefined) delete process.env.PROOF_RECOVERY_SECRET; else process.env.PROOF_RECOVERY_SECRET = previous; }
});

test("프로젝트 전체 일시정지는 설정 시각에 만료되고 잘못된 값은 차단한다", () => {
  const previous = process.env.PROOF_RECOVERY_PAUSED_UNTIL;
  try {
    process.env.PROOF_RECOVERY_PAUSED_UNTIL = "2026-11-21T14:22:00Z";
    expect(recoveryPause(Date.parse("2026-11-21T14:21:00Z"))).toBe(60);
    expect(recoveryPause(Date.parse("2026-11-21T14:22:00Z"))).toBe(0);
    process.env.PROOF_RECOVERY_PAUSED_UNTIL = "invalid";
    expect(recoveryPause()).toBe(3600);
  } finally { if (previous === undefined) delete process.env.PROOF_RECOVERY_PAUSED_UNTIL; else process.env.PROOF_RECOVERY_PAUSED_UNTIL = previous; }
});

test("로그인에서 비밀번호 찾기 및 가입 여부를 숨기는 요청 안내 (UI fixture)", async ({ page }) => {
  await installBackendFixture(page, null);
  await page.route("**/api/auth/forgot-password", route => route.fulfill({ json: { ok: true, message: "가입된 이메일이라면 재설정 안내가 발송됩니다." } }));
  await page.goto("/auth/login");
  await page.getByRole("link", { name: "비밀번호 찾기", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/forgot-password$/);
  await page.reload();
  await page.getByLabel("이메일", { exact: true }).fill("not-a-real-member@example.com");
  await page.getByRole("button", { name: "재설정 메일 요청" }).click();
  await expect(page.getByRole("status")).toContainText("가입된 이메일이라면");
});

test("재설정 화면의 만료 안내 및 모바일 레이아웃 (UI fixture)", async ({ page }) => {
  await installBackendFixture(page, null);
  await page.route("**/api/auth/reset-password", route => route.fulfill({ status: 401, json: { valid: false } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/auth/reset-password");
  await expect(page.locator(".backend-error")).toContainText("만료");
  await expect(page.getByRole("link", { name: "재설정 메일 다시 요청" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("새 비밀번호 전송 및 로그인 복귀 (UI fixture)", async ({ page }) => {
  await installBackendFixture(page, null);
  await page.route("**/api/auth/reset-password", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { valid: true } });
    expect(route.request().postDataJSON()).toEqual({ password: "test-only-new-pass", confirmPassword: "test-only-new-pass" });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/auth/reset-password");
  await page.getByLabel("새 비밀번호", { exact: true }).fill("test-only-new-pass");
  await page.getByLabel("새 비밀번호 확인").fill("test-only-new-pass");
  await page.getByRole("button", { name: "비밀번호 변경", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("비밀번호가 변경됐습니다");
  await page.getByRole("link", { name: "로그인으로 돌아가기" }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);
});

test("서버는 외부 출처와 복구 인증 없는 변경 및 잘못된 코드를 거부한다", async ({ request }) => {
  const cross = await request.post("/api/auth/reset-password", { headers: { origin: "https://attacker.example" }, data: { password: "test-only-password" } });
  expect(cross.status()).toBe(403);
  const missing = await request.get("/api/auth/reset-password");
  expect([401, 503]).toContain(missing.status());
  const callback = await request.get("/auth/callback?code=invalid-test-code&next=/auth/reset-password", { maxRedirects: 0 });
  expect(callback.headers().location).toMatch(/\/auth\/forgot-password\?error=(browser|expired|recovery)$/);
  expect(callback.headers()["cache-control"]).toContain("no-store");
});

test("발송 거부는 성공으로 표시하지 않고 재요청 대기를 유지한다 (UI fixture)", async ({ page }) => {
  await installBackendFixture(page, null);
  let waiting = false;
  await page.route("**/api/auth/forgot-password", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { retryAfterSeconds: waiting ? 3600 : 0 } });
    waiting = true;
    return route.fulfill({ status: 429, headers: { "Retry-After": "3600" }, json: { error: "이메일 요청이 일시적으로 제한됐습니다.", retryAfterSeconds: 3600 } });
  });
  await page.goto("/auth/forgot-password");
  await page.getByLabel("이메일", { exact: true }).fill("fixture@example.com");
  await page.getByRole("button", { name: "재설정 메일 요청" }).click();
  await expect(page.locator(".backend-error")).toContainText("제한");
  await expect(page.locator(".backend-success")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /다시 요청까지/ })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("button", { name: /다시 요청까지/ })).toBeDisabled();
});

test("이전 접수 안내는 다음 제한 오류가 발생하면 사라진다 (UI fixture)", async ({ page }) => {
  await installBackendFixture(page, null);
  await page.clock.install();
  let requests = 0;
  await page.route("**/api/auth/forgot-password", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { retryAfterSeconds: 0 } });
    requests++;
    return requests === 1 ? route.fulfill({ status: 202, json: { delivery: "unconfirmed", retryAfterSeconds: 1, message: "메일 발송 여부는 확인되지 않았습니다." } }) : route.fulfill({ status: 429, json: { error: "메일 서비스 요청이 제한됐습니다.", retryAfterSeconds: 60 } });
  });
  await page.goto("/auth/forgot-password");
  await page.getByLabel("이메일", { exact: true }).fill("fixture@example.com");
  await page.getByRole("button", { name: "재설정 메일 요청" }).click();
  await expect(page.getByText("메일 발송 여부는 확인되지 않았습니다.",{exact:true})).toBeVisible();
  await page.clock.runFor(1500);
  await page.getByRole("button", { name: "재설정 메일 요청" }).click();
  await expect(page.locator(".backend-error")).toContainText("제한");
  await expect(page.getByText("메일 발송 여부는 확인되지 않았습니다.",{exact:true})).toHaveCount(0);
  await expect(page.locator(".backend-success")).toHaveCount(0);
});
