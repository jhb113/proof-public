import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import type { Database } from "./database.types";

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
  const cacheHeaders = new Map<string, string>();
  const supabase = createServerClient<Database>(config.url, config.key, {
    auth: { experimental: { appendPkceFlowIdToRedirects: options.recovery === true } },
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
  return {supabase, apply, json: (data: unknown, status = 200) => apply(NextResponse.json(data,{status}))};
}
export type RequestClient = NonNullable<ReturnType<typeof requestClient>>;
export function unavailable() {return noStore(NextResponse.json({configured: false, error: "회원·IDEA 서버 연결이 아직 설정되지 않았습니다."}, {status: 503}));}
