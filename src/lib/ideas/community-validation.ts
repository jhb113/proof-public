export type CommunityValidationLookup = "available" | "not_found" | "unavailable";

export type CommunityValidation = {
  idea_id: string;
  idea_version: number;
  reviewers: number;
  scored_reviews: number;
  high_quality_reviews: number;
  positive_intent_reviews: number;
  purchase_percent: number | null;
  quality_percent: number | null;
  status: "sample_excluded" | "reverification" | "collecting_reviews" | "quality_pending" | "criteria_not_met" | "criteria_met";
  reason: "sample_practice" | "suspected_manipulation" | "conditions_changed" | "scheduled_recheck"
    | "aggregation_issue" | "insufficient_reviewers" | "positive_intent_below_target"
    | "quality_unscored" | "high_quality_below_target" | "issuance_disabled";
  badge_awarded: boolean;
  benefits_held: boolean;
  recheck_due_at: string | null;
};
