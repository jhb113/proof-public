import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { hydrateProjects, marketWriteError, projectSelection } from "@/lib/server/market";
import type { Json } from "@/lib/supabase/database.types";

/** Open investor projects, plus the viewer's badged IDEAs that can be presented. Mock: no equity or contract. */
export async function GET(request: NextRequest) {
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data: {user}} = await context.supabase.auth.getUser();
    const rows = await context.supabase.from("investor_projects").select(projectSelection).eq("status", "open").order("created_at", {ascending: false}).limit(100);
    if (rows.error) return context.json({error: "Investor Connect를 불러오지 못했습니다."}, 503);
    let eligible: {id: string; title: string}[] = [];
    if (user) {
      const own = await context.supabase.from("ideas").select("id,title").eq("author_id", user.id).eq("visibility", "published").is("deleted_at", null);
      const ownIds = (own.data ?? []).map(row => row.id);
      const badged = ownIds.length ? await context.supabase.from("idea_community_validation").select("idea_id").in("idea_id", ownIds).eq("badge_awarded", true) : {data: []};
      const presented = new Set((rows.data ?? []).map(row => row.idea_id));
      const badgedIds = new Set((badged.data ?? []).map(row => row.idea_id));
      eligible = (own.data ?? []).filter(row => badgedIds.has(row.id) && !presented.has(row.id));
    }
    return context.json({projects: await hydrateProjects(context, rows.data ?? []), eligible, signedIn: Boolean(user), viewerId: user?.id ?? null});
  } catch {
    return context.json({error: "서버에 연결할 수 없습니다."}, 503);
  }
}

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {data: {user}} = await context.supabase.auth.getUser();
    if (!user) return context.json({error: "로그인이 필요합니다."}, 401);
    const body = await readBody(request, 8 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "프로젝트 정보를 확인해주세요."}, 400);
    const {data, error} = await context.supabase.rpc("investor_save_project", {target: null, input: body as Json});
    if (error || !data) {
      const failure = marketWriteError(error?.code, "검증 우수 배지가 있는 공개 IDEA만 소개할 수 있습니다. 투자 단계·희망 금액(100만 원 이상)·팀 규모와 각 항목(5자 이상)을 확인해주세요.");
      return context.json({error: error?.code === "42501" ? "자신의 공개 IDEA만 소개할 수 있습니다." : error?.code === "23505" ? "이미 소개 중인 IDEA입니다." : failure.error}, failure.status);
    }
    return context.json({id: data}, 201);
  } catch {
    return context.json({error: "요청을 처리할 수 없습니다."}, 400);
  }
}
