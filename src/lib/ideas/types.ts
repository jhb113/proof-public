import type { Idea } from "@/lib/mock";

export type AuthUser = { id: string; email?: string; displayName: string };
export type SessionResponse = { configured: boolean; user: AuthUser | null; error?: string };
export type IdeaInput = { title: string; problem: string; solution: string; category: string; visibility: "published" | "draft" };
export type IdeaSample = { slug: string; summary: string; targetAudience: string; developmentStage: string; allowReviews: boolean };
export type DatabaseIdea = Idea & { source: "database"; authorId: string; problem: string; solution: string; visibility: "published" | "draft"; updatedAt: string; sample?: IdeaSample };
export const ideaCategories = ["생산성", "테크·가전", "홈리빙", "라이프스타일", "친환경", "푸드"] as const;
export const databaseIdeaId = (id: string) => /^db-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.slice(3) : null;
export const safeNextPath = (value: unknown) => typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !/[\\\u0000-\u0020]/.test(value) ? value : "/dashboard";

export function validateIdeaInput(value: unknown): {data: IdeaInput; error?: never} | {error: string; data?: never} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {error: "아이디어 정보를 확인해주세요."};
  const input = value as Record<string, unknown>;
  const allowed = ["title", "problem", "solution", "category", "visibility"];
  if (Object.keys(input).some(key => !allowed.includes(key))) return {error: "작성자나 서버 관리 필드는 변경할 수 없습니다."};
  const text = (key: string) => typeof input[key] === "string" ? input[key].trim() : "";
  const data = {title: text("title"), problem: text("problem"), solution: text("solution"), category: text("category"), visibility: input.visibility ?? "published"};
  if (data.title.length < 5 || data.title.length > 80) return {error: "아이디어 이름은 5~80자로 입력해주세요."};
  if ([data.problem, data.solution].some(t => t.length < 15 || t.length > 8000)) return {error: "문제와 해결 방법은 각각 15~8,000자로 입력해주세요."};
  if (!ideaCategories.some(category => category === data.category)) return {error: "분야를 선택해주세요."};
  if (data.visibility !== "published" && data.visibility !== "draft") return {error: "공개 상태를 확인해주세요."};
  return {data: {...data, visibility: data.visibility}};
}
