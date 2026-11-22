import "server-only";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { noStore } from "@/lib/supabase/server";

export function requestOrigin(request: NextRequest) {
  // Next's development URL can normalize 127.0.0.1 to localhost. Match the
  // actual HTTP Host, never a caller-supplied X-Forwarded-Host.
  const url = new URL(request.nextUrl.origin);
  url.host = request.headers.get("host") || request.nextUrl.host;
  return url.origin;
}
export function rejectCrossOrigin(request: NextRequest) {
  if (request.headers.get("origin") !== requestOrigin(request)) return noStore(NextResponse.json({error: "같은 사이트에서만 요청할 수 있습니다."},{status:403}));
  if (request.method !== "DELETE" && !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return noStore(NextResponse.json({error: "JSON 요청이 필요합니다."},{status:415}));
  return null;
}
export async function readBody(request: NextRequest, limit = 65536): Promise<unknown> {
  return JSON.parse((await readBytes(request, limit)).toString("utf8"));
}

export async function readBytes(request: NextRequest, limit: number) {
  // Do not parse unbounded JSON or reflect password/token fields in errors.
  if (Number(request.headers.get("content-length")) > limit) throw new Error("BODY_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("BODY_REQUIRED");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error("BODY_TOO_LARGE"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
export function appOrigin(request: NextRequest) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configured) return requestOrigin(request);
  const url = new URL(configured);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname))) throw new Error("Invalid site origin");
  return url.origin;
}
