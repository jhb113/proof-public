import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runReviewQuality } from "@/lib/server/review-quality";
import { noStore } from "@/lib/supabase/server";

export const maxDuration = 45;
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || secret.length < 32 || !timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return noStore(NextResponse.json({error:"Unauthorized"}, {status:401}));
  }
  try {
    const status = await runReviewQuality();
    return noStore(NextResponse.json({status}));
  } catch {
    console.warn("[review-quality] scheduled worker interrupted");
    return noStore(NextResponse.json({status:"interrupted"}, {status:503}));
  }
}
