export const qualityRubric = {
  specificity: { label: "구체성", max: 25 },
  reasoning: { label: "논리적 근거", max: 30 },
  usefulness: { label: "실질적인 도움", max: 35 },
  relevance: { label: "관련성·진정성", max: 10 },
} as const;

type Criterion = keyof typeof qualityRubric;
export const qualityCriteria = Object.keys(qualityRubric) as Criterion[];
export const highQualityThreshold = 75;
export type QualityResult = Record<Criterion, number> & { explanation: string };
export type ReviewQuality = {
  review_id: string;
  edit_count: number;
  status: "pending" | "running" | "failed" | "blocked" | "completed";
  total: number | null;
  attempts?: number | null;
} & { [K in keyof QualityResult]: QualityResult[K] | null };

export function parseQualityResult(value: unknown): QualityResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== 5 || typeof record.explanation !== "string") return null;
  const explanation = record.explanation.trim();
  if (!explanation || explanation.length > 800) return null;
  const scores = {} as Record<Criterion, number>;
  for (const criterion of qualityCriteria) {
    const score = record[criterion];
    if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > qualityRubric[criterion].max) return null;
    scores[criterion] = score;
  }
  return { ...scores, explanation };
}
