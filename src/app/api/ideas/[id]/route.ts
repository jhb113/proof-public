import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin, readBody } from "@/lib/server/http";
import { databaseIdeaId, validateIdeaInput } from "@/lib/ideas/types";
import { toIdea, publicIdeaSelection, withReviewMetrics } from "@/lib/ideas/adapter";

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
    const [idea] = await withReviewMetrics(context, [toIdea(data)]);
    return context.json({idea});
  } catch {return context.json({error:"IDEA 서버에 연결할 수 없습니다."},503);}
}
async function mutate(request: NextRequest, route: RouteContext, deleting: boolean) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  const id = databaseIdeaId((await route.params).id);
  if (!id) return context.json({error:"Mock 아이디어는 DB 수정·삭제 대상이 아닙니다."},400);
  try {
    const {data:{user},error:authError} = await context.supabase.auth.getUser();
    if (authError || !user) return context.json({error:"로그인이 필요합니다."},401);
    const {data:existing,error:lookupError} = await context.supabase.from("ideas").select("author_id").eq("id",id).maybeSingle();
    if (lookupError) return context.json({error:"아이디어를 확인할 수 없습니다."},503);
    if (!existing) return context.json({error:"아이디어를 찾을 수 없거나 조회 권한이 없습니다."},404);
    if (existing.author_id !== user.id) return context.json({error:"작성자만 아이디어를 수정·삭제할 수 있습니다."},403);
    if (deleting) {
      const {data,error} = await context.supabase.from("ideas").delete().eq("id",id).eq("author_id",user.id).select("id");
      if (error) return context.json({error:"아이디어를 삭제하지 못했습니다."},error.code==="42501" ? 403 : 503);
      if (!data?.length) return context.json({error:"삭제할 아이디어를 찾을 수 없습니다."},404);
      return context.json({ok:true});
    }
    const validated = validateIdeaInput(await readBody(request));
    if (validated.error) return context.json({error:validated.error},400);
    const {data,error} = await context.supabase.from("ideas").update(validated.data!).eq("id",id).eq("author_id",user.id).select(publicIdeaSelection).maybeSingle();
    if (error) return context.json({error:"아이디어를 수정하지 못했습니다."},error.code==="42501" ? 403 : 503);
    if (!data) return context.json({error:"수정할 아이디어를 찾을 수 없습니다."},404);
    return context.json({idea:toIdea(data)});
  } catch {return context.json({error:"아이디어 요청을 처리할 수 없습니다."},400);}
}
export async function PATCH(request:NextRequest, route:RouteContext) {return mutate(request,route,false);}
export async function DELETE(request:NextRequest, route:RouteContext) {return mutate(request,route,true);}
