import type { ReviewInput } from "@/lib/ideas/reviews";
import type { ReviewQuality } from "@/lib/ideas/review-quality";
import type { RichDocument } from "@/lib/ideas/rich-content";
import type { RewardSummary, RewardTier } from "@/lib/rewards";
import type { CommunityValidation } from "@/lib/ideas/community-validation";

type ReviewRow = ReviewInput & {id: string; idea_id: string; author_id: string; created_at: string; idea_version:number; edit_count:number; deleted_at:string|null};
type HelpfulRow = {review_id: string; voter_id: string};
type ReviewSummary = ReviewInput & {id: string; author: string; mine: boolean; helpful_count: number; marked: boolean; updated_at?:string; edit_count?:number; editable_until?:string; can_edit?:boolean; can_delete?:boolean};
export type ProfileRow = {id: string; display_name: string; created_at: string; updated_at: string; bio?:string; avatar_path?:string|null; is_public?:boolean};
export type IdeaRow = {id: string; author_id: string; title: string; problem: string; solution: string; category: string; image_path: string; visibility: "published" | "draft"; legacy_source_id: string | null; created_at: string; updated_at: string;
  summary?:string|null; target_audience?:string|null; development_stage?:string|null; details?:string|null; evidence_url?:string|null; media_paths?:string[];
  content?:RichDocument|null; cover_path?:string|null; current_version?:number; revision?:number; deleted_at?:string|null};
type IdeaWrite = Pick<IdeaRow, "title" | "problem" | "solution" | "category"> & Partial<Pick<IdeaRow, "image_path" | "visibility" | "legacy_source_id">>;
type IdeaEditorDraftRow = {user_id:string; draft_key:string; payload:Json; base_revision:number|null; updated_at:string};
export type Database = {public: {Tables: {
  profiles: {Row: ProfileRow; Insert: Pick<ProfileRow,"id" | "display_name">; Update: Partial<Pick<ProfileRow,"display_name" | "bio" | "avatar_path" | "is_public">>; Relationships: []};
  reward_rep_totals: {Row: {recipient_id:string;tier:RewardTier}; Insert:never; Update:never; Relationships:[]};
  account_deletion_requests: {Row:{user_id:string;status:string;requested_at:string};Insert:never;Update:never;Relationships:[]};
  ideas: {Row: IdeaRow; Insert: IdeaWrite; Update: Partial<Omit<IdeaWrite,"legacy_source_id">>; Relationships: [{foreignKeyName: "ideas_author_id_fkey"; columns: ["author_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"]}]};
  idea_reviews: {Row: ReviewRow; Insert: ReviewInput & {idea_id: string}; Update: Partial<ReviewInput & {deleted_at:string}>; Relationships: []};
  idea_review_quality: {Row: ReviewQuality & {idea_id:string;idea_version:number}; Insert: never; Update: never; Relationships: []};
  idea_review_helpful: {Row: HelpfulRow; Insert: Pick<HelpfulRow, "review_id">; Update: never; Relationships: []};
  idea_samples: {Row: {idea_id:string; slug:string; summary:string; target_audience:string; development_stage:string; allow_reviews:boolean}; Insert: never; Update: never; Relationships: []};
  idea_versions: {Row: {idea_id:string;revision:number;version:number;change_kind:string;decision:string;reason:string;before_content:Json;after_content:Json;created_at:string}; Insert: never; Update: never; Relationships: []};
  idea_editor_drafts: {Row:IdeaEditorDraftRow;Insert:Pick<IdeaEditorDraftRow,"user_id"|"draft_key"|"payload"|"base_revision"|"updated_at">;Update:Partial<Pick<IdeaEditorDraftRow,"payload"|"base_revision"|"updated_at">>;Relationships:[]};
}; Views: {idea_community_validation: {Row:CommunityValidation;Relationships:[]}}; Functions: {
  idea_review_summary: {Args: {target_idea: string}; Returns: ReviewSummary[]};
  authorize_review_quality: {Args:{target_idea:string;target_review:string;reviewer:string;target_edit:number};Returns:boolean};
  claim_review_quality: {Args:{target_idea?:string;target_review?:string;reviewer?:string;target_edit?:number};Returns:{review_id:string;idea_version:number;edit_count:number;claim_token:string;attempts:number;title:string;problem:string;solution:string;good:string;improve:string}[]};
  finish_review_quality: {Args:{target_review:string;target_version:number;target_edit:number;lease:string;result:Json;model_name:string;failure?:string;http_status?:number|null;delay_seconds?:number};Returns:boolean};
  idea_review_metrics: {Args: {target_ideas: string[]}; Returns: {idea_id:string; evaluations:number; positive_votes:number; purchase_votes:number; deep_reviews:number}[]};
  my_review_activity: {Args: Record<string, never>; Returns: {idea_id:string; good:string; helpful_count:number}[]};
  my_reward_summary: {Args: Record<string, never>; Returns: RewardSummary};
  write_idea_v2: {Args:{target:string|null;expected_revision:number|null;input:Json;change_kind:string;reason:string};Returns:string};
  idea_deletion_v2: {Args:{target:string;restore:boolean};Returns:undefined};
  request_account_deletion: {Args:Record<string,never>;Returns:string};
}; Enums: Record<string,never>; CompositeTypes: Record<string,never>}};

export type Json = string | number | boolean | null | { [key:string]: Json | undefined } | Json[];
