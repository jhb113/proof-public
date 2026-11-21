import {expect, test} from "@playwright/test";

test("유지보수 서버는 API 쓰기를 차단하고 공개 조회를 허용한다", async ({request, baseURL}) => {
  test.skip(process.env.PROOF_TEST_MAINTENANCE !== "1", "유지보수 플래그를 설정한 별도 서버에서 실행합니다.");
  for (const [method, path] of [
    ["POST", "/api/ideas"], ["PATCH", "/api/ideas/db-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
    ["DELETE", "/api/ideas/db-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
    ["PUT", "/api/ideas/db-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/reviews"],
    ["POST", "/api/profile/avatar"], ["POST", "/api/auth/signup"],
  ]) {
    const response = await request.fetch(path, {method, headers:{Origin:new URL(baseURL!).origin}, data:{}});
    expect(response.status()).toBe(503);
    expect(response.headers()["retry-after"]).toBe("120");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  expect((await request.get("/ideas")).status()).toBe(200);
  expect((await request.get("/api/auth/session")).status()).toBe(200);
});
