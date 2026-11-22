import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { readBytes, requestOrigin } from "@/lib/server/http";
import { requestClient, unavailable } from "@/lib/supabase/server";
import { maxIdeaImages, storageImagePath } from "@/lib/ideas/rich-content";

const maxBytes = 4 * 1024 * 1024;

export async function GET(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return unavailable();
  const requested = request.nextUrl.searchParams.getAll("path");
  const paths = [...new Set(requested)];
  if (!requested.length || requested.length > maxIdeaImages || paths.length !== requested.length || paths.some(path => !storageImagePath.test(path)))
    return context.json({error:"이미지 경로를 확인해주세요."},400);
  const {data,error} = await context.supabase.storage.from("idea-media").createSignedUrls(paths,120);
  if (error) return context.json({error:"조회할 수 없는 이미지가 포함되어 있습니다."},403);
  const urls = Object.fromEntries((data ?? []).flatMap(item => item.signedUrl ? [[item.path,item.signedUrl]] : []));
  if (Object.keys(urls).length !== paths.length) return context.json({error:"조회할 수 없는 이미지가 포함되어 있습니다."},403);
  return context.json({urls});
}

export async function POST(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return unavailable();
  if (request.headers.get("origin") !== requestOrigin(request)) return context.json({error:"같은 사이트에서만 업로드할 수 있습니다."},403);
  const {data:{user}} = await context.supabase.auth.getUser();
  if (!user) return context.json({error:"로그인이 필요합니다."},401);
  if (!user.email_confirmed_at) return context.json({error:"이메일 인증을 완료해주세요."},403);
  const type = request.headers.get("content-type");
  const extension = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : type === "image/webp" ? "webp" : "";
  if (!extension) return context.json({error:"JPEG, PNG, WebP 이미지를 선택해주세요."},415);
  const bytes = await readBytes(request, maxBytes).catch(() => null);
  if (!bytes) return context.json({error:"이미지는 최대 4MB까지 업로드할 수 있습니다."},413);
  const valid = extension === "jpg" ? bytes.subarray(0,3).equals(Buffer.from([255,216,255]))
    : extension === "png" ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : bytes.subarray(0,4).toString() === "RIFF" && bytes.subarray(8,12).toString() === "WEBP";
  if (!valid) return context.json({error:"이미지 파일 형식이 올바르지 않습니다."},415);
  const path = user.id + "/" + randomUUID() + "." + extension;
  const {error} = await context.supabase.storage.from("idea-media").upload(path, bytes, {contentType:type!,upsert:false});
  if (error) return context.json({error:"이미지를 저장할 수 없습니다. Storage 설정을 확인해주세요."},503);
  const {data:signed,error:signError} = await context.supabase.storage.from("idea-media").createSignedUrl(path,120);
  if (signError || !signed?.signedUrl) return context.json({error:"이미지는 저장됐지만 미리보기 URL을 만들지 못했습니다.",path},503);
  return context.json({path,url:signed.signedUrl},201);
}
