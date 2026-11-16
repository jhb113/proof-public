import type { ReviewInput } from "@/lib/ideas/reviews";

type ReviewRow = ReviewInput & {id: string; idea_id: string; author_id: string; created_at: string};
type HelpfulRow = {review_id: string; voter_id: string};
type ReviewSummary = ReviewInput & {id: string; author: string; mine: boolean; helpful_count: number; marked: boolean};
export type ProfileRow = {id: string; display_name: string; created_at: string; updated_at: string};
export type IdeaRow = {id: string; author_id: string; title: string; problem: string; solution: string; category: string; image_path: string; visibility: "published" | "draft"; legacy_source_id: string | null; created_at: string; updated_at: string};
type IdeaWrite = Pick<IdeaRow, "title" | "problem" | "solution" | "category"> & Partial<Pick<IdeaRow, "image_path" | "visibility" | "legacy_source_id">>;
export type Database = {public: {Tables: {
  profiles: {Row: ProfileRow; Insert: Pick<ProfileRow,"id" | "display_name">; Update: Pick<ProfileRow,"display_name">; Relationships: []};
  ideas: {Row: IdeaRow; Insert: IdeaWrite; Update: Partial<Omit<IdeaWrite,"legacy_source_id">>; Relationships: [{foreignKeyName: "ideas_author_id_fkey"; columns: ["author_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"]}]};
  idea_reviews: {Row: ReviewRow; Insert: ReviewInput & {idea_id: string}; Update: never; Relationships: []};
  idea_review_helpful: {Row: HelpfulRow; Insert: Pick<HelpfulRow, "review_id">; Update: never; Relationships: []};
  idea_samples: {Row: {idea_id:string; slug:string; summary:string; target_audience:string; development_stage:string; allow_reviews:boolean}; Insert: never; Update: never; Relationships: []};
}; Views: Record<string,never>; Functions: {
  idea_review_summary: {Args: {target_idea: string}; Returns: ReviewSummary[]};
  idea_review_metrics: {Args: {target_ideas: string[]}; Returns: {idea_id:string; evaluations:number; positive_votes:number; purchase_votes:number; deep_reviews:number}[]};
  my_review_activity: {Args: Record<string, never>; Returns: {idea_id:string; good:string; helpful_count:number}[]};
}; Enums: Record<string,never>; CompositeTypes: Record<string,never>}};
