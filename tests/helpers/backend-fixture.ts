/** Browser-only server-response fixture. This does NOT verify Supabase/RLS. */
import type { Page } from "@playwright/test";
import type { AuthUser, DatabaseIdea } from "../../src/lib/ideas/types";
import { validateIdeaInput } from "../../src/lib/ideas/types";
export const fixtureUser: AuthUser = {id:"11111111-1111-4111-8111-111111111111",email:"a@proof.test",displayName:"김지우"};
function metadata(data: NonNullable<ReturnType<typeof validateIdeaInput>["data"]>) {
  return {summary:data.summary,targetAudience:data.target_audience,developmentStage:data.development_stage,details:data.details ?? undefined,evidenceUrl:data.evidence_url ?? undefined,mediaPaths:data.media_paths};
}
export async function installBackendFixture(page: Page, initialUser: AuthUser | null = fixtureUser) {
  const state: {user:AuthUser|null; ideas: DatabaseIdea[]; confirmationRequired:boolean} = {user:initialUser,ideas:[],confirmationRequired:true};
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
    const idea:DatabaseIdea={...data,...metadata(data),id:`db-${crypto.randomUUID()}`,source:"database",authorId:state.user.id,creator:state.user.displayName,image:"/images/photo-1497215728101-856f4ea42174.jpg",description:`${data.problem} ${data.solution}`,registeredAt:"2026-10-28",updatedAt:new Date().toISOString(),evaluations:0,positive:0,purchase:0,likes:0,comments:0,score:0,deepReviews:0,eligible:false,revision:1,version:1};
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
    Object.assign(idea,validation.data,metadata(validation.data!),{description:`${validation.data!.problem} ${validation.data!.solution}`});
    return route.fulfill({json:{idea}});
  });
  return state;
}
