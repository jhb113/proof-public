import type { Idea } from "@/lib/mock";
import type { RichDocument } from "@/lib/ideas/rich-content";
import { maxIdeaImages, richMediaPaths, storageImagePath, validateRichContent } from "@/lib/ideas/rich-content";
import type { IdeaQuestion, SolutionAccess } from "@/lib/ideas/questions";
import { isSolutionAccess, validateQuestions, workaroundLength } from "@/lib/ideas/questions";

export type AuthUser = { id: string; email?: string; displayName: string; emailConfirmed?: boolean };
export type SessionResponse = { configured: boolean; user: AuthUser | null; error?: string };
export type IdeaInput = { title: string; problem: string; solution: string; category: string; visibility: "published" | "draft";
  summary?: string; target_audience?: string; development_stage?: string; details?: string | null; evidence_url?: string | null; media_paths?: string[];
  content?: RichDocument | null; cover_path?: string | null;
  workaround?: string | null; questions?: IdeaQuestion[]; solution_access?: SolutionAccess };
export type IdeaSample = { slug: string; summary: string; targetAudience: string; developmentStage: string; allowReviews: boolean };
export type DatabaseIdea = Idea & { source: "database"; authorId: string; problem: string; solution: string; visibility: "published" | "draft"; updatedAt: string; sample?: IdeaSample;
  summary?: string; targetAudience?: string; developmentStage?: string; details?: string; evidenceUrl?: string; mediaPaths?: string[]; mediaUrls?: string[];
  richContent?: RichDocument; coverPath?: string; mediaUrlsByPath?: Record<string,string>; revision?: number; version?: number; deletedAt?: string; canRestore?:boolean;
  /** Community validation badge for the current version (database view). */ validated?: boolean;
  /** Reviewers that count toward the badge for the current version. */ validationReviewers?: number;
  /** How people cope today, before this idea. */ workaround?: string;
  /** What the creator wants reviewers to answer. */ questions?: IdeaQuestion[];
  /** Who may read the method (solution, details, rich content). */ solutionAccess?: SolutionAccess;
  /** The method was withheld from this reader; solution is empty. */ solutionLocked?: boolean;
  /** This reader's request to read a restricted method. */ solutionRequest?: "pending" | "approved" | "declined" };
export const developmentStages = ["아이디어 구상", "설계·디자인", "프로토타입 제작", "MVP·베타 테스트", "제품·서비스 출시"] as const;
export const ideaCategories = ["생산성", "테크·가전", "홈리빙", "라이프스타일", "친환경", "푸드"] as const;
export const databaseIdeaId = (id: string) => /^db-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.slice(3) : null;
export const safeNextPath = (value: unknown) => typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !/[\\\u0000-\u0020]/.test(value) ? value : "/dashboard";

export function validateIdeaInput(value: unknown): {data: IdeaInput; error?: never} | {error: string; data?: never} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {error: "아이디어 정보를 확인해주세요."};
  const input = value as Record<string, unknown>;
  const allowed = ["title", "problem", "solution", "category", "visibility", "summary", "target_audience", "development_stage", "details", "evidence_url", "media_paths", "content", "cover_path", "workaround", "questions", "solution_access"];
  if (Object.keys(input).some(key => !allowed.includes(key))) return {error: "작성자나 서버 관리 필드는 변경할 수 없습니다."};
  const text = (key: string) => typeof input[key] === "string" ? input[key].trim() : "";
  const data = {title: text("title"), problem: text("problem"), solution: text("solution"), category: text("category"), visibility: input.visibility ?? "published"};
  if (data.title.length < 5 || data.title.length > 80) return {error: "아이디어 이름은 5~80자로 입력해주세요."};
  if ([data.problem, data.solution].some(t => t.length < 15 || t.length > 8000)) return {error: "문제와 해결 방법은 각각 15~8,000자로 입력해주세요."};
  if (!ideaCategories.some(category => category === data.category)) return {error: "분야를 선택해주세요."};
  if (data.visibility !== "published" && data.visibility !== "draft") return {error: "공개 상태를 확인해주세요."};
  const extra: Partial<IdeaInput> = {};
  const extended = ["summary","target_audience","development_stage"].some(key => key in input);
  if (extended) {
    const summary = text("summary"), audience = text("target_audience"), stage = text("development_stage");
    if (summary.length < 5 || summary.length > 160) return {error: "한 줄 소개는 5~160자로 입력해주세요."};
    if (audience.length < 5 || audience.length > 400) return {error: "대상 사용자는 5~400자로 입력해주세요."};
    if (!developmentStages.some(option => option === stage)) return {error: "개발 단계를 선택해주세요."};
    Object.assign(extra,{summary,target_audience:audience,development_stage:stage});
  }
  if ("details" in input) {
    const details = text("details");
    if (details.length > 8000) return {error: "상세 설명은 8,000자까지 작성할 수 있습니다."};
    extra.details = details || null;
  }
  if ("evidence_url" in input) {
    const evidence = text("evidence_url");
    if (evidence) {
      try { const url = new URL(evidence); if (url.protocol !== "https:" || url.username || url.password || evidence.length > 500) throw new Error(); }
      catch { return {error: "참고 자료는 HTTPS 링크로 입력해주세요."}; }
    }
    extra.evidence_url = evidence || null;
  }
  if ("media_paths" in input) {
    const paths = input.media_paths;
    if (!Array.isArray(paths) || paths.length > maxIdeaImages || new Set(paths).size !== paths.length || paths.some(path => typeof path !== "string" || !storageImagePath.test(path)))
      return {error: "첨부 이미지 정보를 확인해주세요."};
    extra.media_paths = paths;
  }
  if ("content" in input) {
    if (input.content === null) extra.content = null;
    else {
      const content = validateRichContent(input.content);
      if (content.error || !content.data) return {error:content.error ?? "상세 본문을 확인해주세요."};
      extra.content = content.data;
    }
  }
  if ("cover_path" in input) {
    if (input.cover_path !== null && (typeof input.cover_path !== "string" || !storageImagePath.test(input.cover_path)))
      return {error:"대표 이미지 정보를 확인해주세요."};
    extra.cover_path = input.cover_path as string | null;
  }
  if ("workaround" in input) {
    const workaround = text("workaround");
    if (workaround && (workaround.length < workaroundLength.min || workaround.length > workaroundLength.max))
      return {error: `현재 쓰는 방법은 ${workaroundLength.min}~${workaroundLength.max.toLocaleString("ko-KR")}자로 입력해주세요.`};
    extra.workaround = workaround || null;
  }
  if ("questions" in input) {
    const questions = validateQuestions(input.questions);
    if (questions.error) return {error: questions.error};
    extra.questions = questions.data;
  }
  if ("solution_access" in input) {
    if (!isSolutionAccess(input.solution_access)) return {error: "해결 방법의 공개 범위를 선택해주세요."};
    extra.solution_access = input.solution_access;
  }
  const mediaPaths = extra.media_paths;
  const referenced = [...richMediaPaths(extra.content), ...(extra.cover_path ? [extra.cover_path] : [])];
  if (referenced.length && (!mediaPaths || referenced.some(path => !mediaPaths.includes(path))))
    return {error:"본문과 대표 이미지가 첨부 이미지 목록에 포함되어야 합니다."};
  return {data: {...data, visibility: data.visibility, ...extra}};
}
