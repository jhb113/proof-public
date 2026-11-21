import { NextRequest, NextResponse } from "next/server";
import { requestClient, noStore } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/server/http";
import { safeNextPath } from "@/lib/ideas/types";
import { issueRecovery, recoveryConfigured, recoveryCookie, recoveryCookieOptions } from "@/lib/auth/recovery";

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  const isRecovery = request.nextUrl.searchParams.get("next") === "/auth/reset-password";
  const failure = new URL(isRecovery ? "/auth/forgot-password?error=recovery" : "/auth/login?error=confirmation",requestOrigin(request));
  if (!context) return noStore(NextResponse.redirect(failure));
  const code = request.nextUrl.searchParams.get("code");
  try {
    if (code && code.length <= 4096) {
      const flowId = request.nextUrl.searchParams.get("sb_flow_id");
      const {data,error} = await context.supabase.auth.exchangeCodeForSession(code, { flowId: flowId && flowId.length <= 256 ? flowId : undefined });
      // auth-js returns the PKCE verifier's recovery marker at runtime. The
      // public return type omits it, so inspect the value rather than trusting
      // any callback query parameter to authorize a password change.
      const recovery = "redirectType" in data && data.redirectType === "recovery";
      if (!error && recovery && data.user && data.session && recoveryConfigured()) {
        const response = context.apply(NextResponse.redirect(new URL("/auth/reset-password",requestOrigin(request))));
        response.cookies.set(recoveryCookie,issueRecovery(data.user.id,data.session.access_token,Date.now(),data.user.updated_at ?? ""),recoveryCookieOptions);
        response.headers.set("Referrer-Policy", "no-referrer");
        return response;
      }
      if (!error && !isRecovery) return context.apply(NextResponse.redirect(new URL(safeNextPath(request.nextUrl.searchParams.get("next")),requestOrigin(request))));
    }
  } catch { /* Never expose codes in user-facing errors. */ }
  return context.apply(NextResponse.redirect(failure));
}
