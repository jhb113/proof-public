import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin, readBody } from "@/lib/server/http";
import { databaseIdeaId, validateIdeaInput } from "@/lib/ideas/types";
import { toIdea, publicIdeaSelection, withReviewMetrics } from "@/lib/ideas/adapter";
import type { Json } from "@/lib/supabase/database.types";

type RouteContext = {params: Promise<{id:string}>};
export async function GET(request:NextRequest, route: RouteContext) {
  const context = requestClient(request); if (!context) return unavailable();
  const id = databaseIdeaId((await route.params).id);
  if (!id) return context.json({error:"DB 아이디어 주소가 올바르지 않습니다."},400);
  try {
    const {data:{user}} = await context.supabase.auth.getUser();
    let query = context.supabase.from("ideas").select(publicIdeaSelection).eq("id",id);
    if (!user) query = query.eq("visibility","published");
    const {data,error} = await query.maybeSingle();
    if (error) return context.json({error:"아이디어를 조회할 수 없습니다."},503);
    if (!data) return context.json({error:"아이디어를 찾을 수 없거나 조회 권한이 없습니다."},404);
    const [idea] = await withReviewMetrics(context, [toIdea(data)], {open: true});
    return context.json({idea});
  } catch {return context.json({error:"IDEA 서버에 연결할 수 없습니다."},503);}
}
async function mutate(request: NextRequest, route: RouteContext, operation: "edit" | "delete" | "restore") {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = databaseIdeaId((await route.params).id);
  if (!id) return context.json({error:"Mock 아이디어는 DB 수정·삭제 대상이 아닙니다."},400);
  try {
    const {data:{user},error:authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error:"로그인이 필요합니다."},401);
    if (!user.email_confirmed_at) return context.json({error:"이메일 인증을 완료해주세요."},403);
    const {data:existing,error:lookupError} = await context.supabase.from("ideas").select("author_id").eq("id",id).maybeSingle();
    if (lookupError) return context.json({error:"아이디어를 확인할 수 없습니다."},503);
    if (!existing) return context.json({error:"아이디어를 찾을 수 없거나 조회 권한이 없습니다."},404);
    if (existing.author_id !== user.id) return context.json({error:"작성자만 아이디어를 수정·삭제할 수 있습니다."},403);
    if (operation !== "edit") {
      const {error} = await context.supabase.rpc("idea_deletion_v2",{target:id,restore:operation==="restore"});
      if (error) return context.json({error:error.code==="22023" ? "7일 복구 기간이 지났습니다." : "삭제 상태를 변경할 수 없습니다."},error.code==="42501" ? 403 : error.code==="22023" ? 409 : 503);
      return context.json({ok:true});
    }
    const body = await readBody(request, 400 * 1024);
    if (!body || typeof body !== "object" || Array.isArray(body)) return context.json({error:"수정 정보를 확인해주세요."},400);
    const {revision,changeKind,reason,...input} = body as Record<string,unknown>;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision<1 ||
      typeof changeKind !== "string" || !["minor","major","fundamental"].includes(changeKind) ||
      typeof reason !== "string" || reason.trim().length < 3 || reason.trim().length > 400) return context.json({error:"변경 유형과 사유를 확인해주세요."},400);
    const validated = validateIdeaInput(input);
    if (validated.error) return context.json({error:validated.error},400);
    const {error:writeError} = await context.supabase.rpc("write_idea_v2",{target:id,expected_revision:revision,input:validated.data! as unknown as Json,change_kind:changeKind,reason:reason.trim()});
    if (writeError) {
      if (writeError.code==="PT409"||writeError.code==="40001") return context.json({error:"다른 곳에서 먼저 수정했습니다. 새로고침 후 다시 시도해주세요."},409);
      if (writeError.code==="22023") return context.json({error:"공개된 문제·지금의 대안·해결 방법·질문·분야·대상의 변경은 심사 대기로 제출해주세요."},400);
      return context.json({error:"아이디어를 수정하지 못했습니다."},writeError.code==="42501" ? 403 : 503);
    }
    const {data,error} = await context.supabase.from("ideas").select(publicIdeaSelection).eq("id",id).maybeSingle();
    if (error) return context.json({error:"아이디어를 수정하지 못했습니다."},error.code==="42501" ? 403 : 503);
    if (!data) return context.json({error:"수정할 아이디어를 찾을 수 없습니다."},404);
    const [idea] = await withReviewMetrics(context,[toIdea(data)]);
    return context.json({idea,pending:changeKind!=="minor"});
  } catch {return context.json({error:"아이디어 요청을 처리할 수 없습니다."},400);}
}
export async function PATCH(request:NextRequest, route:RouteContext) {return mutate(request,route,"edit");}
export async function DELETE(request:NextRequest, route:RouteContext) {return mutate(request,route,"delete");}
export async function POST(request:NextRequest, route:RouteContext) {return mutate(request,route,"restore");}
