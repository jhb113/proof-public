import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin, readBody } from "@/lib/server/http";

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const body = await readBody(request) as Record<string,unknown>;
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || !password || password.length>256) return context.json({error:"이메일과 비밀번호를 확인해주세요."},400);
    const {error} = await context.supabase.auth.signInWithPassword({email,password});
    if (error) return context.json({error:"로그인하지 못했습니다. 이메일 확인 여부와 로그인 정보를 확인해주세요."}, error.status===429 ? 429 : 401);
    return context.json({ok:true});
  } catch {return context.json({error:"로그인 요청을 처리할 수 없습니다."},400);}
}
