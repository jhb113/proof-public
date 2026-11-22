import { test, expect } from "@playwright/test";
import type { RichDocument } from "../src/lib/ideas/rich-content";

const enabled=process.env.PROOF_RUN_CONNECTED_TESTS==="1" && !!process.env.PROOF_TEST_USER_A_EMAIL && !!process.env.PROOF_TEST_USER_A_PASSWORD && !!process.env.PROOF_TEST_USER_B_EMAIL && !!process.env.PROOF_TEST_USER_B_PASSWORD;
const basics={title:"리치 편집기 전용 연결 검증",problem:"글과 이미지 순서가 저장 후 바뀌는지 전용 계정으로 확인합니다.",solution:"본문 JSON과 안정적인 미디어 경로를 같은 순서로 저장합니다.",category:"생산성",summary:"편집기 연결을 확인하는 전용 테스트",target_audience:"두 전용 검증 계정만 사용하는 테스트",development_stage:"아이디어 구상"};
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z4nUAAAAASUVORK5CYII=","base64");

test("실제 Supabase 편집기: JSON·Storage·초안 RLS·교체·이력·평가 보존",async({browser,baseURL})=>{
  test.setTimeout(90_000);
  test.skip(!enabled,"인증된 전용 A/B와 명시적 연결 테스트 플래그가 필요합니다.");
  const bypass=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const contextOptions={baseURL,...(bypass ? {extraHTTPHeaders:{"x-vercel-protection-bypass":bypass,"x-vercel-set-bypass-cookie":"true"}} : {})};
  const a=await browser.newContext(contextOptions),b=await browser.newContext(contextOptions),anon=await browser.newContext(contextOptions);
  const share=process.env.VERCEL_SHARE_BYPASS_SECRET;
  if(share) for(const context of [a,b,anon]) expect((await context.request.get(`/?_vercel_share=${encodeURIComponent(share)}`)).status()).toBe(200);
  const headers={Origin:new URL(baseURL!).origin};
  let ideaId:string|undefined,reviewId:string|undefined;
  try {
    for(const [context,label] of [[a,"A"],[b,"B"]] as const) {
      const response=await context.request.post("/api/auth/login",{headers,data:{email:process.env[`PROOF_TEST_USER_${label}_EMAIL`],password:process.env[`PROOF_TEST_USER_${label}_PASSWORD`]}});
      const result=await response.json().catch(()=>({error:"응답 본문 없음"}));
      const reason=typeof result.error==="string" ? result.error : result.error?.code ?? result.code ?? "구조화 오류";
      expect(response.status(),`${label} 로그인: ${reason}`).toBe(200);
    }
    const uploads:string[]=[];
    for(let n=0;n<4;n++) {
      const response=await a.request.post("/api/ideas/media",{headers:{...headers,"Content-Type":"image/png"},data:png});
      expect(response.status()).toBe(201);const result=await response.json();expect(result.url).toMatch(/^https:\/\//);uploads.push(result.path);
    }
    const content:RichDocument={type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"이미지 앞의 설명"}]},{type:"image",attrs:{path:uploads[0],id:"first",alt:"첫 이미지",caption:"개념 이미지",width:75,align:"left"}},{type:"paragraph",content:[{type:"text",text:"두 이미지 사이의 설명",marks:[{type:"bold"}]}]},{type:"image",attrs:{path:uploads[1],id:"second",alt:"두 번째 이미지",caption:"",width:100,align:"center"}}]};
    let payload={...basics,visibility:"draft",content,cover_path:uploads[2],media_paths:uploads.slice(0,3)};
    const created=await a.request.post("/api/ideas",{headers:{...headers,"Idempotency-Key":crypto.randomUUID()},data:payload});expect(created.status()).toBe(201);
    let idea=(await created.json()).idea;ideaId=idea.id;const path=`/api/ideas/${ideaId}`;
    expect(idea.richContent).toEqual(content);
    expect((await b.request.get(path)).status()).toBe(404);expect((await anon.request.get(path)).status()).toBe(404);
    const query=new URLSearchParams({path:uploads[0]});
    expect((await (await b.request.get(`/api/ideas/media?${query}`)).json()).urls?.[uploads[0]]).toBeUndefined();
    expect((await (await anon.request.get(`/api/ideas/media?${query}`)).json()).urls?.[uploads[0]]).toBeUndefined();
    const draft=await a.request.put("/api/ideas/editor-draft",{headers,data:{key:ideaId,payload,baseRevision:idea.revision}});expect(draft.status()).toBe(200);
    expect((await (await b.request.get(`/api/ideas/editor-draft?key=${ideaId}`)).json()).draft).toBeNull();
    expect((await anon.request.get(`/api/ideas/editor-draft?key=${ideaId}`)).status()).toBe(401);
    expect((await a.request.post("/api/auth/logout",{headers,data:{}})).status()).toBe(200);
    expect((await a.request.post("/api/auth/login",{headers,data:{email:process.env.PROOF_TEST_USER_A_EMAIL,password:process.env.PROOF_TEST_USER_A_PASSWORD}})).status()).toBe(200);
    expect((await (await a.request.get(`/api/ideas/editor-draft?key=${ideaId}`)).json()).draft.payload.content).toEqual(content);
    payload={...payload,visibility:"published"};
    let changed=await a.request.patch(path,{headers,data:{...payload,revision:idea.revision,changeKind:"minor",reason:"공개 조회 및 평가 권한 검사"}});expect(changed.status()).toBe(200);idea=(await changed.json()).idea;
    expect((await (await b.request.get(path)).json()).idea.richContent).toEqual(content);
    expect((await (await anon.request.get(`/api/ideas/media?${query}`)).json()).urls[uploads[0]]).toMatch(/^https:\/\//);
    expect((await b.request.patch(path,{headers,data:{...payload,revision:idea.revision,changeKind:"minor",reason:"권한 없는 수정 검사"}})).status()).toBe(403);
    const reviews=`${path}/reviews`;
    expect((await b.request.post(reviews,{headers,data:{needed:"필요함",purchase:"구매/사용할 생각 있음",price:10000,good:"문장과 이미지가 순서대로 표시되어 이해하기 쉽습니다.",improve:"이미지 설명을 조금 더 보완하면 좋겠습니다.",deep:false}})).status()).toBe(201);
    reviewId=(await (await b.request.get(reviews)).json()).reviews.find((review:{mine:boolean})=>review.mine)?.id;expect(reviewId).toBeTruthy();
    expect((await a.request.patch(reviews,{headers,data:{reviewId,marked:true}})).status()).toBe(200);
    const next:RichDocument={...content,content:content.content.map((node,index)=>index===1 ? {...node,attrs:{...node.attrs,path:uploads[3]}} : node)};
    changed=await a.request.patch(path,{headers,data:{...payload,content:next,cover_path:uploads[0],media_paths:uploads,revision:idea.revision,changeKind:"minor",reason:"본문 한 장과 대표 이미지만 변경"}});expect(changed.status()).toBe(200);
    const reloaded=(await (await a.request.get(path)).json()).idea;
    expect(reloaded.richContent).toEqual(next);expect(reloaded.coverPath).toBe(uploads[0]);expect(reloaded.version).toBe(idea.version);
    expect(reloaded.evaluations).toBe(1);
    const reviewed=(await (await b.request.get(reviews)).json()).reviews.find((review:{id:string})=>review.id===reviewId);expect(reviewed.helpfulCount).toBe(1);
    expect((await (await a.request.get(`${path}/history`)).json()).history.length).toBeGreaterThanOrEqual(2);
    const page=await a.newPage();await page.goto(`/ideas/${ideaId}`);await page.reload();
    await expect(page.locator(".rich-document")).toContainText("두 이미지 사이의 설명");await expect(page.locator(".rich-document figure")).toHaveCount(2);
  } finally {
    if(ideaId) {
      if(reviewId) {
        await a.request.patch(`/api/ideas/${ideaId}/reviews`,{headers,data:{reviewId,marked:false}});
        await b.request.delete(`/api/ideas/${ideaId}/reviews`,{headers});
      }
      await a.request.delete(`/api/ideas/editor-draft?key=${ideaId}`,{headers});
      await a.request.delete(`/api/ideas/${ideaId}`,{headers});
    }
    // Immutable files are retained: they remain referenced by the soft-deleted
    // test idea/version snapshots. Never delete another user's Storage objects.
    await a.close();await b.close();await anon.close();
  }
});
