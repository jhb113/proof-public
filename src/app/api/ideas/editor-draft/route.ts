import { NextRequest } from "next/server";
import { maxIdeaImages, richMediaPaths, storageImagePath, validateRichContent } from "@/lib/ideas/rich-content";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { requestClient, unavailable } from "@/lib/supabase/server";

const maxDraftBytes = 350 * 1024;
const allowedPayloadKeys = new Set([
  "title","category","summary","target_audience","development_stage","problem","solution","details","evidence_url","visibility",
  "changeKind","reason","content","cover_path","media_paths",
]);
const validDraftKey = (value: string | null) => value === "new" || /^db-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value ?? "");

function validatePayload(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "임시 저장 내용을 확인해주세요.";
  const payload=value as Record<string,unknown>;
  if (Object.keys(payload).some(key=>!allowedPayloadKeys.has(key)) || new TextEncoder().encode(JSON.stringify(payload)).length>maxDraftBytes)
    return "임시 저장 내용이 너무 크거나 허용되지 않은 필드를 포함합니다.";
  const textKeys=["title","category","summary","target_audience","development_stage","problem","solution","details","evidence_url","visibility","changeKind","reason"];
  if (textKeys.some(key=>key in payload && typeof payload[key]!=="string")) return "임시 저장 입력값을 확인해주세요.";
  const paths=payload.media_paths;
  if (paths !== undefined && (!Array.isArray(paths) || paths.length>maxIdeaImages || new Set(paths).size!==paths.length || paths.some(path=>typeof path!=="string" || !storageImagePath.test(path))))
    return "임시 저장 이미지 정보를 확인해주세요.";
  const checkedContent=payload.content === undefined || payload.content === null ? undefined : validateRichContent(payload.content);
  if (checkedContent?.error) return checkedContent.error;
  if (payload.cover_path !== undefined && payload.cover_path !== null && (typeof payload.cover_path!=="string" || !storageImagePath.test(payload.cover_path)))
    return "임시 저장 대표 이미지 정보를 확인해주세요.";
  const referenced=[...richMediaPaths(checkedContent?.data),...(typeof payload.cover_path==="string" ? [payload.cover_path] : [])];
  if (referenced.length && (!Array.isArray(paths) || referenced.some(path=>!paths.includes(path))))
    return "임시 저장 본문 이미지가 첨부 목록에 포함되어야 합니다.";
  return null;
}

async function authenticated(request: NextRequest) {
  const context=requestClient(request);
  if (!context) return {response:unavailable()};
  const {data:{user},error}=await context.supabase.auth.getUser();
  if (error || !user) return {response:context.json({error:"로그인이 필요합니다."},401)};
  if (!user.email_confirmed_at) return {response:context.json({error:"이메일 인증을 완료해주세요."},403)};
  return {context,user};
}

export async function GET(request:NextRequest) {
  const auth=await authenticated(request); if (auth.response) return auth.response;
  const key=request.nextUrl.searchParams.get("key");
  if (!validDraftKey(key)) return auth.context.json({error:"임시 저장 키를 확인해주세요."},400);
  const {data,error}=await auth.context.supabase.from("idea_editor_drafts").select("payload,base_revision,updated_at")
    .eq("user_id",auth.user.id).eq("draft_key",key!).maybeSingle();
  if (error) return auth.context.json({error:"임시 저장 내용을 불러오지 못했습니다."},503);
  return auth.context.json({draft:data ? {payload:data.payload,baseRevision:data.base_revision,updatedAt:data.updated_at} : null});
}

export async function PUT(request:NextRequest) {
  const rejected=rejectCrossOrigin(request); if(rejected)return rejected;
  const auth=await authenticated(request); if (auth.response) return auth.response;
  const body=await readBody(request,400*1024).catch(()=>null) as Record<string,unknown>|null;
  if (!body || !validDraftKey(typeof body.key==="string" ? body.key : null) || (body.baseRevision!==null && body.baseRevision!==undefined && (!Number.isSafeInteger(body.baseRevision)||Number(body.baseRevision)<1)))
    return auth.context.json({error:"임시 저장 요청을 확인해주세요."},400);
  const payloadError=validatePayload(body.payload); if(payloadError)return auth.context.json({error:payloadError},400);
  const updatedAt=new Date().toISOString();
  const {data,error}=await auth.context.supabase.from("idea_editor_drafts").upsert({
    user_id:auth.user.id,draft_key:body.key as string,payload:body.payload as never,
    base_revision:body.baseRevision == null ? null : Number(body.baseRevision),updated_at:updatedAt,
  },{onConflict:"user_id,draft_key"}).select("updated_at").single();
  if(error)return auth.context.json({error:"임시 저장에 실패했습니다."},503);
  return auth.context.json({ok:true,updatedAt:data.updated_at});
}

export async function DELETE(request:NextRequest) {
  const rejected=rejectCrossOrigin(request); if(rejected)return rejected;
  const auth=await authenticated(request); if (auth.response) return auth.response;
  const key=request.nextUrl.searchParams.get("key");
  if(!validDraftKey(key))return auth.context.json({error:"임시 저장 키를 확인해주세요."},400);
  const {error}=await auth.context.supabase.from("idea_editor_drafts").delete().eq("user_id",auth.user.id).eq("draft_key",key!);
  if(error)return auth.context.json({error:"임시 저장 내용을 삭제하지 못했습니다."},503);
  return auth.context.json({ok:true});
}
