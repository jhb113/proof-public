import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin, readBody, appOrigin } from "@/lib/server/http";
import { safeNextPath } from "@/lib/ideas/types";

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const body = await readBody(request) as Record<string,unknown>;
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const displayName = typeof body?.displayName === "string" ? body.displayName.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || password.length<8 || password.length>256 || displayName.length<2 || displayName.length>50) return context.json({error:"이메일, 8자 이상의 비밀번호, 2~50자 이름을 확인해주세요."},400);
    const callback = new URL("/auth/callback", appOrigin(request)); callback.searchParams.set("next",safeNextPath(body.next));
    const {data,error} = await context.supabase.auth.signUp({email,password,options:{data:{display_name:displayName},emailRedirectTo:callback.toString()}});
    if (error) return context.json({error:"가입 요청을 완료하지 못했습니다. 잠시 후 다시 시도해주세요."},error.status===429 ? 429 : 400);
    return context.json({ok:true,confirmationRequired:!data.session,message:data.session ? "회원가입이 완료됐습니다." : "가입 요청을 확인했습니다. 이메일로 받은 확인 링크를 열어주세요. 이미 가입했다면 로그인을 이용해주세요."});
  } catch {return context.json({error:"회원가입 요청을 처리할 수 없습니다."},400);}
}
