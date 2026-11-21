import { NextRequest, NextResponse } from "next/server";
import { requestClient, unavailable, noStore } from "@/lib/supabase/server";
import { appOrigin, readBody, rejectCrossOrigin } from "@/lib/server/http";
import { recoveryConfigured, recoveryWaitCookie, recoveryWait, issueRecoveryWait, recoveryCookieOptions } from "@/lib/auth/recovery";

function failed(status: number, seconds: number) {
  const response = noStore(NextResponse.json({ error: status === 429 ? "이메일 요청이 일시적으로 제한됐습니다. 표시된 대기 시간이 지난 뒤 한 번만 다시 요청해주세요. 계정 가입 여부와 관계없는 안내입니다." : "지금은 재설정 메일을 요청할 수 없습니다. 잠시 후 다시 시도해주세요.", retryAfterSeconds: seconds }, { status }));
  response.headers.set("Retry-After", String(seconds));
  if (status === 429) response.cookies.set(recoveryWaitCookie, issueRecoveryWait(seconds), { ...recoveryCookieOptions, maxAge: seconds });
  return response;
}
export async function GET(request: NextRequest) {
  return noStore(NextResponse.json({ retryAfterSeconds: recoveryWait(request.cookies.get(recoveryWaitCookie)?.value) }));
}

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request); if (rejected) return rejected;
  if (!recoveryConfigured()) return unavailable();
  const waiting = recoveryWait(request.cookies.get(recoveryWaitCookie)?.value);
  if (waiting) return failed(429, waiting);
  const context = requestClient(request, { recovery: true }); if (!context) return unavailable();
  let email: string;
  try {
    const body = await readBody(request) as Record<string, unknown>;
    email = typeof body?.email === "string" ? body.email.trim() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return context.json({ error: "올바른 이메일을 입력해주세요." }, 400);
  } catch { return context.json({ error: "올바른 이메일을 입력해주세요." }, 400); }
  const redirectTo = new URL("/auth/callback", appOrigin(request));
  redirectTo.searchParams.set("next", "/auth/reset-password");
  try {
    const { error } = await context.supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.toString() });
    if (error) {
      const code = ["over_email_send_rate_limit", "over_request_rate_limit", "email_address_not_authorized"].includes(error.code ?? "") ? error.code : "delivery_rejected";
      console.warn("[auth-recovery] delivery request failed", { status: error.status ?? 0, code });
      // Do not apply pending SDK cookies after rejected delivery: the SDK has
      // already replaced the legacy verifier, even though no email was sent.
      return failed(error.status === 429 ? 429 : 503, error.code === "over_email_send_rate_limit" ? 3600 : 60);
    }
  } catch { console.warn("[auth-recovery] delivery transport failed"); return failed(503, 60); }
  const response = context.json({ ok: true, retryAfterSeconds: 60, message: "요청을 접수했습니다. 가입된 이메일이라면 안내 메일이 도착합니다. 스팸함도 확인해주세요." });
  response.cookies.set(recoveryWaitCookie, issueRecoveryWait(60), { ...recoveryCookieOptions, maxAge: 60 });
  return response;
}
