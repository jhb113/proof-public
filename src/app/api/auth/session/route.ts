import { NextRequest, NextResponse } from "next/server";
import { requestClient, noStore } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return noStore(NextResponse.json({configured: false, user: null}));
  try {
    const {data: {user}, error} = await context.supabase.auth.getUser();
    if (error && error.status && error.status >= 500) return context.json({configured: true,user: null,error: "인증 서버에 연결할 수 없습니다."},503);
    if (!user) return context.json({configured: true,user: null});
    const {data:profile,error:profileError} = await context.supabase.from("profiles").select("display_name").eq("id",user.id).maybeSingle();
    if (profileError) return context.json({configured:true,user:null,error:"계정 프로필을 조회할 수 없습니다. DB 마이그레이션과 권한을 확인해주세요."},503);
    if (!profile) return context.json({configured:true,user:null,error:"계정 프로필이 아직 준비되지 않았습니다. 가입 시 프로필 생성 설정을 확인해주세요."},409);
    return context.json({configured: true,user:{id:user.id,email:user.email,displayName:profile.display_name,emailConfirmed:!!user.email_confirmed_at}});
  } catch {return context.json({configured:true,user:null,error:"인증 서버에 연결할 수 없습니다."},503);}
}
