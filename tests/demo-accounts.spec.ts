import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { demoMakerIds, demoReviewerIds, isDemoAccount, isDemoMaker } from "../src/lib/demo-accounts";

// Postgres md5(text)::uuid: the 32 hex digits laid out as a uuid.
const md5Uuid = (text: string) => {
  const h = createHash("md5").update(text).digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
};

test("시연 계정 id는 시드의 md5 규칙과 같다", () => {
  const seed = readFileSync("supabase/seeds/demo-case.sql", "utf8");
  expect(seed).toContain("md5('proof:demo:v1:maker')::uuid");
  expect(seed).toContain("md5('proof:demo:v1:maker2')::uuid");
  expect(seed).toContain("md5('proof:demo:v1:reviewer:' || i)::uuid");
  expect(seed).toContain("generate_series(1, 20)");
  expect(demoMakerIds).toEqual([md5Uuid("proof:demo:v1:maker"), md5Uuid("proof:demo:v1:maker2")]);
  expect(demoReviewerIds).toEqual(Array.from({length: 20}, (_, i) => md5Uuid("proof:demo:v1:reviewer:" + (i + 1))));
  expect(isDemoMaker(demoMakerIds[1])).toBe(true);
  expect(isDemoMaker(demoReviewerIds[0])).toBe(false);
  expect(isDemoAccount(demoReviewerIds[19])).toBe(true);
  expect(isDemoAccount("00000000-0000-4000-8000-000000000000")).toBe(false);
  expect(isDemoAccount(undefined)).toBe(false);
});
