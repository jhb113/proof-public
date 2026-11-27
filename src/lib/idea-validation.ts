import type { Idea } from "@/lib/mock";

export const seededDemoDeepReviews: Record<Idea["id"], number> = {
  "focus-timer": 18,
  "orbit-desk": 17,
  "quiet-keyboard": 9,
  "refill-cleaner": 14,
  "fold-bottle": 16,
  "pet-health-tag": 14,
  "solo-meal-kit": 13,
  "local-walk-club": 12,
  "solid-shower-kit": 13,
  "commute-coffee-pass": 12,
};

type IdeaConditionInput = Pick<
  Idea,
  "evaluations" | "positive" | "purchase"
> & {
  deepReviews: number;
};

export type IdeaCondition = {
  key: "evaluations" | "positive" | "purchase" | "deepReviews";
  label: string;
  value: number;
  target: number;
  unit: "명" | "%" | "건";
  complete: boolean;
  remaining: number;
};

export function getDemoIdeaConditions(idea: IdeaConditionInput): IdeaCondition[] {
  const conditions: Omit<IdeaCondition, "complete" | "remaining">[] = [
    {
      key: "evaluations",
      label: "평가자",
      value: idea.evaluations,
      target: 100,
      unit: "명",
    },
    {
      key: "positive",
      label: "긍정 평가",
      value: idea.positive,
      target: 70,
      unit: "%",
    },
    {
      key: "purchase",
      label: "구매 의향",
      value: idea.purchase,
      target: 20,
      unit: "%",
    },
    {
      key: "deepReviews",
      label: "심층 평가",
      value: idea.deepReviews,
      target: 15,
      unit: "건",
    },
  ];

  return conditions.map((condition) => ({
    ...condition,
    complete: condition.value >= condition.target,
    remaining: Math.max(condition.target - condition.value, 0),
  }));
}

export function meetsDemoIdeaConditions(idea: IdeaConditionInput): boolean {
  return getDemoIdeaConditions(idea).every((condition) => condition.complete);
}
