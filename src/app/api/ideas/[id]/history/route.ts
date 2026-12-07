import { NextRequest } from "next/server";
import { databaseIdeaId } from "@/lib/ideas/types";
import { requestClient, unavailable } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, route: RouteContext) {
  const context = requestClient(request);
  if (!context) return unavailable();
  const id = databaseIdeaId((await route.params).id);
  if (!id) return context.json({error:"아이디어 주소를 확인해주세요."},400);
  const {data:{user}} = await context.supabase.auth.getUser();
  if (!user) return context.json({error:"로그인이 필요합니다."},401);
  const {data:idea,error:lookupError}=await context.supabase.from("ideas").select("author_id").eq("id",id).maybeSingle();
  if (lookupError) return context.json({error:"아이디어를 불러올 수 없습니다."},503);
  if (!idea || idea.author_id !== user.id) return context.json({error:"수정 이력은 작성자만 열람할 수 있습니다."},403);
  const {data,error}=await context.supabase.from("idea_versions").select("revision,version,change_kind,decision,reason,created_at,decision_note").eq("idea_id",id).order("revision",{ascending:false}).limit(50);
  if (error) return context.json({error:"수정 이력을 불러올 수 없습니다."},503);
  return context.json({history:data});
}
