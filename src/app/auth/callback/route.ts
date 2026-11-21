import { NextRequest, NextResponse } from "next/server";
import { requestClient, noStore } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/server/http";
import { safeNextPath } from "@/lib/ideas/types";
import { issueRecovery, recoveryConfigured, recoveryCookie, recoveryCookieOptions, pkceCookiePrefix, readPkce } from "@/lib/auth/recovery";

export async function GET(request: NextRequest) {
  const flowId = request.nextUrl.searchParams.get("sb_flow_id");
  if (flowId && /^[a-zA-Z0-9_-]{8,64}$/.test(flowId)) {
    for (const cookie of readPkce(request.cookies.get(pkceCookiePrefix + flowId)?.value,flowId)) request.cookies.set(cookie.name,cookie.value);
  }
  const context = requestClient(request);
  const isRecovery = request.nextUrl.searchParams.get("next") === "/auth/reset-password";
  const failure = new URL(isRecovery ? "/auth/forgot-password?error=recovery" : "/auth/login?error=confirmation",requestOrigin(request));
  if (!context) return noStore(NextResponse.redirect(failure));
  const code = request.nextUrl.searchParams.get("code");
  try {
    if (code && code.length <= 4096) {
      if (flowId !== null && !/^[a-zA-Z0-9_-]{8,64}$/.test(flowId)) {
        failure.searchParams.set("error", isRecovery ? "browser" : "confirmation");
        return context.apply(NextResponse.redirect(failure));
      }
      const {data,error} = await context.supabase.auth.exchangeCodeForSession(code, { flowId: flowId ?? undefined });
      if (error && isRecovery) {
        const reason = error.code === "pkce_code_verifier_not_found" ? "browser" : ["flow_state_expired", "flow_state_not_found", "otp_expired"].includes(error.code ?? "") ? "expired" : "recovery";
        console.warn("[auth-recovery] callback rejected", { reason, status: error.status ?? 0, hasFlowId: Boolean(flowId) });
        failure.searchParams.set("error", reason);
      }
      // auth-js returns the PKCE verifier's recovery marker at runtime. The
      // public return type omits it, so inspect the value rather than trusting
      // any callback query parameter to authorize a password change.
      const recovery = "redirectType" in data && data.redirectType === "recovery";
      if (!error && recovery && data.user && data.session && recoveryConfigured()) {
        const response = context.apply(NextResponse.redirect(new URL("/auth/reset-password",requestOrigin(request))));
        response.cookies.set(recoveryCookie,issueRecovery(data.user.id,data.session.access_token,Date.now(),data.user.updated_at ?? ""),recoveryCookieOptions);
        if (flowId) response.cookies.set(pkceCookiePrefix + flowId,"",{ ...recoveryCookieOptions, maxAge: 0 });
        response.headers.set("Referrer-Policy", "no-referrer");
        return response;
      }
      if (!error && !isRecovery) return context.apply(NextResponse.redirect(new URL(safeNextPath(request.nextUrl.searchParams.get("next")),requestOrigin(request))));
    }
  } catch { if (isRecovery) console.warn("[auth-recovery] callback transport failed"); }
  return context.apply(NextResponse.redirect(failure));
}
