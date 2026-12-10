import { NextRequest } from "next/server";
import { readBody, rejectCrossOrigin } from "@/lib/server/http";
import { rewardTierFor } from "@/lib/rewards";
import { workLabelLength } from "@/lib/ideas/reviews";
import { readOwnRewards, readPublicRewardTier } from "@/lib/server/rewards";
import { requestClient, unavailable } from "@/lib/supabase/server";

type RouteContext = {params: Promise<{id:string}>};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, route: RouteContext) {
  const context = requestClient(request);
  if (!context) return unavailable();
  const {supabase,json} = context;
  const {id} = await route.params;
  const {data:{user}} = await supabase.auth.getUser();
  if (id === "me" && !user) return json({error:"로그인이 필요합니다."},401);
  const target = id === "me" ? user!.id : id;
  if (!uuid.test(target)) return json({error:"공개 프로필을 찾을 수 없습니다."},404);
  // Until the work_label migration is applied, read the profile without it rather than fail.
  const withWork = await supabase.from("profiles").select("id,display_name,bio,avatar_path,is_public,work_label").eq("id",target).maybeSingle();
  const {data,error} = withWork.error?.code === "42703"
    ? await supabase.from("profiles").select("id,display_name,bio,avatar_path,is_public").eq("id",target).maybeSingle()
    : withWork;
  if (error) return json({error:"프로필을 불러오지 못했습니다."},503);
  if (!data) return json({error:"공개 프로필을 찾을 수 없습니다."},404);
  const owner = user?.id === target;
  const [{data:ideas,error:ideaError},{data:reviews,error:reviewError}, avatar, rewards, publicTier, deletion] = await Promise.all([
    supabase.from("ideas").select("id,title").eq("author_id",target).eq("visibility","published").is("deleted_at",null).order("created_at",{ascending:false}).limit(30),
    supabase.from("idea_reviews").select("id,idea_id,idea_version,good").eq("author_id",target).is("deleted_at",null).order("created_at",{ascending:false}).limit(30),
    data.avatar_path ? supabase.storage.from("proof-avatars").createSignedUrl(data.avatar_path,120) : null,
    owner ? readOwnRewards(supabase) : null,
    owner ? null : readPublicRewardTier(supabase, target),
    owner ? supabase.from("account_deletion_requests").select("status,requested_at").eq("user_id",target).maybeSingle() : null,
  ]);
  if (ideaError || reviewError) return json({error:"공개 활동을 불러오지 못했습니다."},503);
  const reviewIdeaIds = [...new Set(reviews.map(review=>review.idea_id))];
  const visibleIdeas = reviewIdeaIds.length ? await supabase.from("ideas").select("id,current_version").in("id",reviewIdeaIds)
    .eq("visibility","published").is("deleted_at",null) : {data:[],error:null};
  if (visibleIdeas.error) return json({error:"공개 평가를 불러오지 못했습니다."},503);
  const visible = new Map(visibleIdeas.data.map(row=>[row.id,row.current_version]));
  const reputationTier = rewards ? rewardTierFor(rewards.rep) : publicTier;
  return json({profile:{id:target,name:data.display_name,bio:data.bio,workLabel:("work_label" in data ? data.work_label : null) ?? null,avatar:avatar?.data?.signedUrl,isPublic:data.is_public,reputationTier},
    ideas, reviews:reviews.filter(review=>visible.get(review.idea_id)===review.idea_version), owner,
    ...(owner ? {email:user.email,confirmed:!!user.email_confirmed_at,deletion:deletion?.data ?? null,rewards} : {})});
}

export async function PATCH(request: NextRequest, route: RouteContext) {
  const rejected = rejectCrossOrigin(request);
  if (rejected) return rejected;
  const context = requestClient(request);
  if (!context) return unavailable();
  const {id} = await route.params;
  const {supabase,json} = context;
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) return json({error:"로그인이 필요합니다."},401);
  if (!user.email_confirmed_at || id !== "me") return json({error:"이메일 인증을 마친 본인만 수정할 수 있습니다."},403);
  const input = await readBody(request).catch(()=>null) as Record<string,unknown> | null;
  // workLabel is optional so older clients that send only name, bio and isPublic keep working.
  const keys = input ? Object.keys(input).sort().join(",") : "";
  const work = typeof input?.workLabel === "string" ? input.workLabel.trim() : null;
  if (!input || (keys !== "bio,isPublic,name" && keys !== "bio,isPublic,name,workLabel") || typeof input.name !== "string" ||
    input.name.trim().length<2 || input.name.trim().length>50 || typeof input.bio!=="string" || input.bio.length>500 || typeof input.isPublic!=="boolean" ||
    ("workLabel" in input && input.workLabel !== null && typeof input.workLabel !== "string") ||
    (work && (work.length < workLabelLength.min || work.length > workLabelLength.max))) {
    return json({error:`닉네임, 자기소개, 현업 소개(${workLabelLength.min}~${workLabelLength.max}자), 공개 설정을 확인해주세요.`},400);
  }
  const {error}=await supabase.from("profiles").update({display_name:input.name.trim(),bio:input.bio.trim(),is_public:input.isPublic,
    ...("workLabel" in input ? {work_label:work || null} : {})}).eq("id",user.id);
  if (error) return json({error:error.code==="22023"?"닉네임은 30일에 한 번 변경할 수 있습니다.":"프로필을 저장할 수 없습니다."},error.code==="22023"?409:503);
  return json({ok:true});
}
