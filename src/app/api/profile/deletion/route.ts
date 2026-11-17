import { NextRequest } from "next/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { requestClient, unavailable } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const rejected=rejectCrossOrigin(request);
  if (rejected) return rejected;
  const context=requestClient(request);
  if (!context) return unavailable();
  const {supabase,json}=context;
  const {data:{user}}=await supabase.auth.getUser();
  if (!user?.email || !user.email_confirmed_at) return json({error:"이메일 인증을 마친 계정으로 로그인해주세요."},401);
  const body=await readBody(request).catch(()=>null) as {password?:unknown}|null;
  if (!body || Object.keys(body).length!==1 || typeof body.password!=="string" || !body.password || body.password.length>256) return json({error:"현재 비밀번호를 입력해주세요."},400);
  const confirmed=await supabase.auth.signInWithPassword({email:user.email,password:body.password});
  if (confirmed.error || confirmed.data.user?.id!==user.id) return json({error:"본인 인증에 실패했습니다."},403);
  const {data,error}=await supabase.rpc("request_account_deletion");
  if (error) return json({error:"탈퇴 요청을 기록하지 못했습니다."},error.code==="42501"?403:503);
  return json({requestedAt:data},201);
}
