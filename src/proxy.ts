import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requestClient } from "@/lib/supabase/server";

export async function proxy(request: NextRequest) {
  if (process.env.PROOF_WRITE_MAINTENANCE === "1" && request.nextUrl.pathname.startsWith("/api/") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    return NextResponse.json({error:"서비스 업데이트 중입니다. 잠시 후 다시 시도해주세요."}, {
      status:503, headers:{"Cache-Control":"no-store", "Retry-After":"120"},
    });
  }
  const context = requestClient(request);
  if (!context) return NextResponse.next();
  try { await context.supabase.auth.getClaims(); } catch { /* APIs verify current Auth identity separately with getUser(). */ }
  return context.apply(NextResponse.next({request}));
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|images/|avatars/|project-fallback.svg).*)"] };
