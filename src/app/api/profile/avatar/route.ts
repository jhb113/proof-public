import { NextRequest } from "next/server";
import { readBytes, requestOrigin } from "@/lib/server/http";
import { requestClient, unavailable } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const context = requestClient(request);
  if (!context) return unavailable();
  const {supabase,json} = context;
  if (request.headers.get("origin") !== requestOrigin(request)) return json({error:"같은 사이트에서만 업로드할 수 있습니다."},403);
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) return json({error:"로그인이 필요합니다."},401);
  if (!user.email_confirmed_at) return json({error:"이메일 인증이 필요합니다."},403);
  const type=request.headers.get("content-type");
  const extension=type==="image/jpeg"?"jpg":type==="image/png"?"png":type==="image/webp"?"webp":"";
  if (!extension) return json({error:"JPEG, PNG, WebP 파일을 선택해주세요."},415);
  const bytes=await readBytes(request,2*1024*1024).catch(()=>null);
  if (!bytes) return json({error:"프로필 이미지는 2MB까지 업로드할 수 있습니다."},413);
  const valid=extension==="jpg"?bytes.subarray(0,3).equals(Buffer.from([255,216,255]))
    :extension==="png"?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    :bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WEBP";
  if (!valid) return json({error:"이미지 형식을 확인해주세요."},415);
  const previous = await supabase.from("profiles").select("avatar_path").eq("id",user.id).maybeSingle();
  if (previous.error) return json({error:"프로필 스키마를 확인해주세요."},503);
  const path=user.id+"/avatar-"+Date.now()+"."+extension;
  const bucket=supabase.storage.from("proof-avatars");
  const upload=await bucket.upload(path,bytes,{contentType:type!,upsert:false});
  if (upload.error) return json({error:"이미지를 저장하지 못했습니다."},503);
  const write=await supabase.from("profiles").update({avatar_path:path}).eq("id",user.id);
  if (write.error) {await bucket.remove([path]);return json({error:"프로필 사진을 바꾸지 못했습니다."},503);}
  if (previous.data?.avatar_path && previous.data.avatar_path !== path) await bucket.remove([previous.data.avatar_path]);
  return json({ok:true});
}
