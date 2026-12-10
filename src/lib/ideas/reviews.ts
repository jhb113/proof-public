import type { ReviewQuality } from "./review-quality";
import type { ReviewAnswers } from "./questions";

export const needs = ["필요함", "잘 모르겠음", "필요하지 않음"] as const;
export const purchaseIntents = ["구매/사용할 생각 있음", "가격에 따라 고려", "사용하지 않을 것 같음"] as const;

export type ReviewInput = {
  needed: string;
  purchase: string;
  price: number;
  good: string;
  improve: string;
  deep: boolean;
};

export type IdeaReview = Omit<ReviewInput, "deep"> & {
  ideaId: string;
  deep?: boolean;
  id?: string;
  author?: string;
  mine?: boolean;
  helpfulCount?: number;
  marked?: boolean;
  quality?: ReviewQuality;
  qualityAvailable?: boolean;
  /** The reader's own answers to the creator's questions; only on their own review. */
  answers?: ReviewAnswers;
};

export function parseReview(input: unknown): ReviewInput | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const {needed, purchase, price, good, improve, deep, ...extra} = input as Record<string, unknown>;
  if (Object.keys(extra).length || typeof deep !== "boolean" || typeof price !== "number" ||
      !Number.isInteger(price) || price < 0 || price > 100_000_000 ||
      typeof needed !== "string" || !needs.some(option => option === needed) ||
      typeof purchase !== "string" || !purchaseIntents.some(option => option === purchase) ||
      typeof good !== "string" || typeof improve !== "string") return null;
  const minimum = deep ? 50 : 10;
  const clean = [good.trim(), improve.trim()];
  if (clean.some(text => text.length < minimum || text.length > 4000)) return null;
  return {needed, purchase, price, good: clean[0], improve: clean[1], deep};
}
