import { NextRequest, NextResponse } from "next/server";
import { requestClient, unavailable, noStore } from "@/lib/supabase/server";
import { appOrigin, readBody, rejectCrossOrigin } from "@/lib/server/http";
import { recoveryConfigured, recoveryWaitCookie, recoveryWait, recoveryPause, issueRecoveryWait, recoveryCookieOptions, pkceCookiePrefix } from "@/lib/auth/recovery";
import { randomInt } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

function failed(status: number, seconds: number) {
  const response = noStore(NextResponse.json({ error: status === 429 ? "이메일 요청이 일시적으로 제한됐습니다. 표시된 대기 시간이 지난 뒤 한 번만 다시 요청해주세요. 계정 가입 여부와 관계없는 안내입니다." : "지금은 재설정 메일을 요청할 수 없습니다. 잠시 후 다시 시도해주세요.", retryAfterSeconds: seconds }, { status }));
  response.headers.set("Retry-After", String(seconds));
  return response;
}
export async function GET(request: NextRequest) {
  return noStore(NextResponse.json({ retryAfterSeconds: Math.max(recoveryPause(), recoveryWait(request.cookies.get(recoveryWaitCookie)?.value)), paused: recoveryPause() > 0 }));
}

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  if (!recoveryConfigured()) return unavailable();
  const waiting = Math.max(recoveryPause(), recoveryWait(request.cookies.get(recoveryWaitCookie)?.value));
  if (waiting) return failed(429, waiting);
  if (request.cookies.getAll().filter(cookie => cookie.name.startsWith(pkceCookiePrefix)).length >= 8) {
    const response = failed(429,3600);
    response.cookies.set(recoveryWaitCookie, issueRecoveryWait(3600), { ...recoveryCookieOptions, maxAge: 3600 });
    return response;
  }
  const context = requestClient(request, { recovery: true }); if (!context) return unavailable();
  let email: string;
  try {
    const body = await readBody(request) as Record<string, unknown>;
    email = typeof body?.email === "string" ? body.email.trim() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return context.json({ error: "올바른 이메일을 입력해주세요." }, 400);
  } catch { return context.json({ error: "올바른 이메일을 입력해주세요." }, 400); }
  const redirectTo = new URL("/auth/callback", appOrigin(request));
  redirectTo.searchParams.set("next", "/auth/reset-password");
  const started = Date.now(); const minimumDuration = 1500 + randomInt(0, 300);
  try {
    const { error } = await context.supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.toString() });
    if (error) {
      const code = ["over_email_send_rate_limit", "over_request_rate_limit", "email_address_not_authorized"].includes(error.code ?? "") ? error.code : "delivery_rejected";
      console.warn("[auth-recovery] delivery request failed", { status: error.status ?? 0, code });
    }
  } catch { console.warn("[auth-recovery] delivery transport failed"); }
  await delay(Math.max(0, minimumDuration - (Date.now() - started)));
  // The upstream per-address quota can reveal whether an account exists.
  // Report project-wide pauses above, but never surface individual outcomes.
  // 202 means the request was processed, not that delivery succeeded or queued.
  const response = context.applyRecovery(NextResponse.json({ delivery: "unconfirmed", retryAfterSeconds: 60, message: "요청을 처리했지만 메일 발송 여부는 확인되지 않았습니다. 개인정보 보호를 위해 가입 여부와 개별 발송 결과를 공개하지 않습니다. 메일이 도착하지 않으면 발송 제한이나 메일 설정을 확인해야 합니다." }, { status: 202 }));
  response.cookies.set(recoveryWaitCookie, issueRecoveryWait(60), { ...recoveryCookieOptions, maxAge: 60 });
  return response;
}
