import { expect, test } from "@playwright/test";
import { classifyQualityFailure, parseQualityRetryAfter, qualityRetryDelay } from "../src/lib/ideas/quality-retry";

test("classifies capacity, quota, credentials, and invalid output separately", () => {
  expect([503,429,401,403,404,502].map(code => classifyQualityFailure("http",code)))
    .toEqual(["capacity","rate_limit","auth","auth","request","upstream"]);
  expect(classifyQualityFailure("schema")).toBe("schema");
  expect(classifyQualityFailure("timeout")).toBe("timeout");
});

test("persisted backoff grows with bounded jitter and observes numeric and dated Retry-After", () => {
  expect([1,2,3,4,5].map(attempt => qualityRetryDelay("capacity",attempt,null,0.5))).toEqual([68,135,270,540,1080]);
  expect(qualityRetryDelay("rate_limit",1,300,0)).toBe(300);
  expect(parseQualityRetryAfter("200")).toBe(200);
  expect(parseQualityRetryAfter("Thu, 26 Nov 2026 00:05:00 GMT",Date.UTC(2026,10,26))).toBe(300);
  expect(parseQualityRetryAfter("invalid")).toBeNull();
  expect(qualityRetryDelay("rate_limit",100,9999,1)).toBe(3600);
});

test("scheduled worker rejects requests without its bearer token", async ({request}) => {
  expect((await request.get("/api/internal/review-quality")).status()).toBe(401);
});
