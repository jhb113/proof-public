/** Browser-only server-response fixture. This does NOT verify Supabase/RLS. */
import type { Page } from "@playwright/test";
import type { AuthUser, DatabaseIdea } from "../../src/lib/ideas/types";
import { validateIdeaInput } from "../../src/lib/ideas/types";
export const fixtureUser: AuthUser = {id:"11111111-1111-4111-8111-111111111111",email:"a@proof.test",displayName:"김지우"};
function metadata(data: NonNullable<ReturnType<typeof validateIdeaInput>["data"]>, mediaUrls: Record<string,string>) {
  const mediaPaths=data.media_paths ?? [];
  const mediaUrlsByPath=Object.fromEntries(mediaPaths.flatMap(path=>mediaUrls[path] ? [[path,mediaUrls[path]]] : []));
  return {
    summary:data.summary,targetAudience:data.target_audience,developmentStage:data.development_stage,
    details:data.details ?? undefined,evidenceUrl:data.evidence_url ?? undefined,mediaPaths,
    mediaUrls:mediaPaths.flatMap(path=>mediaUrls[path] ? [mediaUrls[path]] : []),mediaUrlsByPath,
    richContent:data.content ?? undefined,coverPath:data.cover_path ?? undefined,
    workaround:data.workaround ?? undefined,questions:data.questions,solutionAccess:data.solution_access,
  };
}
export async function installBackendFixture(page: Page, initialUser: AuthUser | null = fixtureUser) {
  const state: {user:AuthUser|null; ideas: DatabaseIdea[]; confirmationRequired:boolean; drafts:Record<string,unknown>; mediaUrls:Record<string,string>} = {
    user:initialUser,ideas:[],confirmationRequired:true,drafts:{},mediaUrls:{},
  };
  let mediaSequence=0;
  await page.route("**/api/auth/*", async route => {
    const action = new URL(route.request().url()).pathname.split("/").at(-1);
    if (action === "session") return route.fulfill({json:{configured:true,user:state.user}});
    if (action === "logout") {state.user=null; return route.fulfill({json:{ok:true}});}
    if (action === "signup") return route.fulfill({json:{ok:true,confirmationRequired:state.confirmationRequired,message:"가입 요청을 확인했습니다. 이메일로 받은 확인 링크를 열어주세요."}});
    state.user=fixtureUser; return route.fulfill({json:{ok:true}});
  });
  await page.route("**/api/ideas",async route => {
    if (route.request().method() === "GET") return route.fulfill({json:{configured:true,ideas:state.ideas.filter(i => i.visibility === "published" || i.authorId === state.user?.id)}});
    if (!state.user) return route.fulfill({status:401,json:{error:"로그인이 필요합니다."}});
    const validation = validateIdeaInput(route.request().postDataJSON());
    if (validation.error) return route.fulfill({status:400,json:{error:validation.error}});
    const data = validation.data!;
    const meta=metadata(data,state.mediaUrls);
    const idea:DatabaseIdea={...data,...meta,id:`db-${crypto.randomUUID()}`,source:"database",authorId:state.user.id,creator:state.user.displayName,image:(meta.coverPath && meta.mediaUrlsByPath[meta.coverPath]) || "/images/photo-1497215728101-856f4ea42174.jpg",description:`${data.problem} ${data.solution}`,registeredAt:"2026-10-28",updatedAt:new Date().toISOString(),evaluations:0,positive:0,purchase:0,likes:0,comments:0,score:0,deepReviews:0,eligible:false,revision:1,version:1};
    state.ideas.push(idea);return route.fulfill({status:201,json:{idea}});
  });
  await page.route("**/api/ideas/db-*",async route => {
    const id=new URL(route.request().url()).pathname.split("/").at(-1);
    const idea=state.ideas.find(i => i.id===id);
    if (!idea) return route.fulfill({status:404,json:{error:"아이디어 없음"}});
    if (route.request().method()==="GET") return route.fulfill({json:{idea}});
    if (idea.authorId!==state.user?.id) return route.fulfill({status:403,json:{error:"작성자만 수정할 수 있습니다."}});
    if (route.request().method()==="DELETE") {idea.deletedAt=new Date().toISOString();return route.fulfill({json:{ok:true}});}
    if (route.request().method()==="POST") {delete idea.deletedAt;return route.fulfill({json:{ok:true}});}
    const payload=route.request().postDataJSON();
    delete payload.revision; delete payload.changeKind; delete payload.reason;
    const validation=validateIdeaInput(payload);
    if(validation.error)return route.fulfill({status:400,json:{error:validation.error}});
    const meta=metadata(validation.data!,state.mediaUrls);
    Object.assign(idea,validation.data,meta,{image:(meta.coverPath && meta.mediaUrlsByPath[meta.coverPath]) || idea.image,description:`${validation.data!.problem} ${validation.data!.solution}`});
    return route.fulfill({json:{idea}});
  });
  await page.route("**/api/ideas/db-*/solution",async route=>{
    if(route.request().method()==="GET")return route.fulfill({json:{requests:[{id:"33333333-3333-4333-8333-333333333333",person:"도윤",note:"소품 가게를 하고 있어요",status:"pending",at:"2026-12-10T09:00:00Z"}],views:[{person:"하린",count:2,at:"2026-12-10T08:00:00Z"}]}});
    if(route.request().method()==="POST")return route.fulfill({status:201,json:{status:"pending"}});
    return route.fulfill({json:{saved:true}});
  });
  await page.route("**/api/ideas/editor-draft*",async route=>{
    const url=new URL(route.request().url());
    const key=url.searchParams.get("key") ?? String((route.request().postDataJSON() as {key?:string}|null)?.key ?? "");
    if(route.request().method()==="GET")return route.fulfill({json:{draft:state.drafts[key] ?? null}});
    if(route.request().method()==="DELETE"){delete state.drafts[key];return route.fulfill({json:{ok:true}});}
    const body=route.request().postDataJSON() as {payload:Record<string,unknown>;baseRevision:number|null};
    state.drafts[key]={payload:body.payload,baseRevision:body.baseRevision,updatedAt:new Date().toISOString()};
    return route.fulfill({json:{ok:true,updatedAt:new Date().toISOString()}});
  });
  await page.route("**/api/ideas/media*",async route=>{
    if(route.request().method()==="GET") {
      const url=new URL(route.request().url());
      const urls=Object.fromEntries(url.searchParams.getAll("path").flatMap(path=>state.mediaUrls[path] ? [[path,state.mediaUrls[path]]] : []));
      return route.fulfill({json:{urls}});
    }
    mediaSequence+=1;
    const contentType=route.request().headers()["content-type"] ?? "image/png";
    const extension=contentType.includes("webp") ? "webp" : contentType.includes("jpeg") ? "jpg" : "png";
    const suffix=mediaSequence.toString(16).padStart(12,"0");
    const path=`${fixtureUser.id}/00000000-0000-4000-8000-${suffix}.${extension}`;
    const url=`/project-fallback.svg?fixture=${mediaSequence}`;
    state.mediaUrls[path]=url;
    return route.fulfill({status:201,json:{path,url}});
  });
  return state;
}
