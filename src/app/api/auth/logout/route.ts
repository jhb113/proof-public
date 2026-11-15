import { NextRequest } from "next/server";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { rejectCrossOrigin } from "@/lib/server/http";

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  const context = requestClient(request); if (!context) return unavailable();
  try {
    const {error} = await context.supabase.auth.signOut({scope:"local"});
    if (error) return context.json({error:"로그아웃을 완료하지 못했습니다. 다시 시도해주세요."},503);
    return context.json({ok:true});
  } catch {return context.json({error:"인증 서버에 연결할 수 없습니다."},503);}
}
