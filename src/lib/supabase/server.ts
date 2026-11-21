import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import type { Database } from "./database.types";
import { issuePkce, pkceCookiePrefix, recoveryCookieOptions } from "@/lib/auth/recovery";

export function supabaseConfig() {
  if (process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_PROOF_DEMO === "1") return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)))) return null;
    if (key.startsWith("sb_secret_")) return null;
    if (!key.startsWith("sb_publishable_")) {
      const parts = key.split(".");
      if (parts.length !== 3 || JSON.parse(Buffer.from(parts[1], "base64url").toString()).role !== "anon") return null;
    }
    return {url: parsed.origin, key};
  } catch { return null; }
}

export function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

/** A new user-scoped client per request; never use a service-role key here. */
export function requestClient(request: NextRequest, options: { recovery?: boolean } = {}) {
  const config = supabaseConfig();
  if (!config) return null;
  const pending = new Map<string, {name: string; value: string; options: CookieOptions}>();
  let recoverySnapshot: typeof pending | undefined;
  let recoveryFlowId: string | null = null;
  const cacheHeaders = new Map<string, string>();
  const supabase = createServerClient<Database>(config.url, config.key, {
    auth: { experimental: { appendPkceFlowIdToRedirects: options.recovery === true } },
    ...(options.recovery ? { global: { fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      // Auth creates the verifier before sending mail and may erase it on an
      // error. Commit the same prepared cookie set regardless of delivery to
      // avoid revealing account existence through body, status or cookie shape.
      if (url.origin === config.url && url.pathname === "/auth/v1/recover") {
        recoverySnapshot = new Map(pending);
        const redirect = url.searchParams.get("redirect_to");
        recoveryFlowId = redirect ? new URL(redirect).searchParams.get("sb_flow_id") : null;
      }
      return fetch(input, init);
    } } } : {}),
    cookieOptions: {httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/"},
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, headers) {
        for (const cookie of cookies) { request.cookies.set(cookie.name, cookie.value); pending.set(cookie.name, cookie); }
        for (const [key,value] of Object.entries(headers)) cacheHeaders.set(key,value);
      },
    },
  });
  function apply(response: NextResponse) {
    for (const {name,value,options} of pending.values()) response.cookies.set(name,value,options);
    for (const [name,value] of cacheHeaders) response.headers.set(name,value);
    return noStore(response);
  }
  function applyRecovery(response: NextResponse) {
    if (recoveryFlowId && /^[a-zA-Z0-9_-]{8,64}$/.test(recoveryFlowId)) {
      // Isolate prepared verifiers per link instead of committing the SDK's
      // shared five-slot ring. Failed retries must never evict a valid link.
      const cookies = [...(recoverySnapshot?.values() ?? [])]
        .filter(cookie => cookie.value && cookie.name.includes(`-flow-${recoveryFlowId}-code-verifier`))
        .map(({name,value}) => ({name,value}));
      response.cookies.set(pkceCookiePrefix + recoveryFlowId, issuePkce(recoveryFlowId,cookies), { ...recoveryCookieOptions, maxAge: 3600 });
    }
    return noStore(response);
  }
  return {supabase, apply, applyRecovery, json: (data: unknown, status = 200) => apply(NextResponse.json(data,{status}))};
}
export type RequestClient = NonNullable<ReturnType<typeof requestClient>>;
export function unavailable() {return noStore(NextResponse.json({configured: false, error: "회원·IDEA 서버 연결이 아직 설정되지 않았습니다."}, {status: 503}));}
