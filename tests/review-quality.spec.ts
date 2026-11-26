import { expect, test } from "@playwright/test";
import { highQualityThreshold, parseQualityResult, qualityCriteria } from "../src/lib/ideas/review-quality";

test("품질 배점과 74·75·85점 경계", () => {
  for (const [specificity, score] of [[9, 74], [10, 75], [20, 85]]) {
    const result = parseQualityResult({ specificity, reasoning: 25, usefulness: 30, relevance: 10, explanation: "구체적인 개선 기준을 설명합니다." });
    expect(result).not.toBeNull();
    const total = qualityCriteria.reduce((sum, key) => sum + result![key], 0);
    expect(total).toBe(score);
    expect(total >= highQualityThreshold).toBe(score >= 75);
  }
});

test("잘못된 모델 응답은 점수로 저장하지 않는다", () => {
  const result = {specificity: 25, reasoning: 30, usefulness: 35, relevance: 10, explanation: "충분한 근거"};
  for (const invalid of [
    {...result, total: 100},
    {...result, reasoning: 31},
    {...result, usefulness: 1.5},
    {...result, specificity: "25"},
    {...result, relevance: -1},
    {...result, explanation: " "},
  ]) expect(parseQualityResult(invalid)).toBeNull();
});
