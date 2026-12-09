import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { hydrateProjects, marketWriteError, profileNames, projectSelection } from "@/lib/server/market";
import { uuidOf } from "@/lib/market/types";
import type { Json } from "@/lib/supabase/database.types";

type RouteContext = {params: Promise<{id: string}>};

/** Project detail. Interests are visible only to the owner (all) and each investor (their own). */
export async function GET(request: NextRequest, route: RouteContext) {
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const {data: {user}} = await context.supabase.auth.getUser();
    const row = await context.supabase.from("investor_projects").select(projectSelection).eq("id", id).maybeSingle();
    if (row.error) return context.json({error: "프로젝트를 불러오지 못했습니다."}, 503);
    if (!row.data) return context.json({error: "프로젝트를 찾을 수 없습니다."}, 404);
    const [[project], interests] = await Promise.all([
      hydrateProjects(context, [row.data]),
      user ? context.supabase.from("investor_interests").select("id,investor_id,organization,amount,message,status,reply,created_at")
        .eq("project_id", id).order("created_at", {ascending: false}) : Promise.resolve({data: [], error: null}),
    ]);
    const names = await profileNames(context, (interests.data ?? []).map(row => row.investor_id));
    return context.json({project, viewer: {signedIn: Boolean(user), id: user?.id ?? null, isOwner: user?.id === row.data.owner_id},
      interests: (interests.data ?? []).map(row => ({id: row.id, investorId: row.investor_id, investorName: names.get(row.investor_id) ?? "Proof 사용자",
        organization: row.organization, amount: row.amount, message: row.message, status: row.status, reply: row.reply, createdAt: row.created_at}))});
  } catch {
    return context.json({error: "서버에 연결할 수 없습니다."}, 503);
  }
}

/** Owner updates or closes the project. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = uuidOf((await route.params).id);
  if (!id) return context.json({error: "프로젝트를 찾을 수 없습니다."}, 404);
  try {
    const body = await readBody(request, 8 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error: "프로젝트 정보를 확인해주세요."}, 400);
    const {error} = await context.supabase.rpc("investor_save_project", {target: id, input: body as Json});
    if (error) { const failure = marketWriteError(error.code, "각 항목을 확인해주세요."); return context.json({error: failure.error}, failure.status); }
    return context.json({ok: true});
  } catch {
    return context.json({error: "요청을 처리할 수 없습니다."}, 400);
  }
}
