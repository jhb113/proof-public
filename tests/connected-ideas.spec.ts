import {test,expect} from "@playwright/test";

const emailA=process.env.PROOF_TEST_USER_A_EMAIL, passwordA=process.env.PROOF_TEST_USER_A_PASSWORD;
const emailB=process.env.PROOF_TEST_USER_B_EMAIL, passwordB=process.env.PROOF_TEST_USER_B_PASSWORD;
const enabled=process.env.PROOF_RUN_CONNECTED_TESTS==="1" && !!emailA && !!passwordA && !!emailB && !!passwordB;
const content={title:"Phase 2 연결 테스트 IDEA",problem:"전용 계정으로 공개·비공개 권한을 확인합니다.",solution:"전용 계정으로만 임시 테스트 레코드를 작성합니다.",category:"생산성",summary:"두 계정으로 공유를 확인하는 도구",target_audience:"검증용 테스트 계정 사용자",development_stage:"아이디어 구상"};
const evaluation={needed:"필요함",purchase:"구매/사용할 생각 있음",price:0,good:"두 계정에서 평가 내역을 볼 수 있습니다.",improve:"사용 흐름 설명을 조금 더 추가하면 좋겠습니다.",deep:false};

test("실제 Supabase A/B: 초안·공개·평가·Helpful·삭제 복구",async({browser,baseURL})=>{
  test.setTimeout(90_000);
  test.skip(!enabled,"이메일 확인을 마친 전용 A/B 계정과 명시적 실행 플래그가 필요합니다.");
  const bypass=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const contextOptions={baseURL,...(bypass ? {extraHTTPHeaders:{"x-vercel-protection-bypass":bypass,"x-vercel-set-bypass-cookie":"true"}} : {})};
  const a=await browser.newContext(contextOptions),b=await browser.newContext(contextOptions),anon=await browser.newContext(contextOptions);
  const share=process.env.VERCEL_SHARE_BYPASS_SECRET;
  if(share) for(const context of [a,b,anon]) expect((await context.request.get(`/?_vercel_share=${encodeURIComponent(share)}`)).status()).toBe(200);
  const headers={Origin:new URL(baseURL!).origin};
  let path:string|undefined;
  try {
    for(const [ctx,label,email,password] of [[a,"A",emailA,passwordA],[b,"B",emailB,passwordB]] as const) {
      const response=await ctx.request.post("/api/auth/login",{headers,data:{email,password}});
      const result=await response.json().catch(()=>({error:"응답 본문 없음"}));
      const reason=typeof result.error==="string" ? result.error : result.error?.code ?? result.code ?? "구조화 오류";
      const cookieNames=(await ctx.cookies()).map(cookie=>cookie.name).join(",") || "쿠키 없음";
      expect(response.status(),`${label} 로그인: ${reason}; Preview 쿠키: ${cookieNames}`).toBe(200);
    }
    const previousRuns=(await (await a.request.get("/api/ideas")).json()).ideas.filter((item:{title:string;deletedAt?:string|null})=>item.title===content.title && !item.deletedAt);
    for(const item of previousRuns as {id:string}[]) expect((await a.request.delete(`/api/ideas/${item.id}`,{headers})).status()).toBe(200);
    const userA=(await (await a.request.get("/api/auth/session")).json()).user;
    const userB=(await (await b.request.get("/api/auth/session")).json()).user;
    expect(userA.id).not.toBe(userB.id);
    const created=await a.request.post("/api/ideas",{headers,data:{...content,visibility:"draft"}});
    expect(created.status()).toBe(201);
    const idea=(await created.json()).idea;
    path="/api/ideas/"+idea.id;
    expect((await b.request.get(path)).status()).toBe(404);
    expect((await anon.request.get(path)).status()).toBe(404);
    expect((await a.request.patch(path,{headers,data:{...content,visibility:"published",revision:idea.revision,changeKind:"minor",reason:"연결 테스트를 위해 공개"}})).status()).toBe(200);
    expect((await b.request.get(path)).status()).toBe(200);
    expect((await b.request.patch(path,{headers,data:content})).status()).toBe(403);
    expect((await b.request.delete(path,{headers})).status()).toBe(403);
    const reviews=path+"/reviews";
    expect((await a.request.post(reviews,{headers,data:evaluation})).status()).toBe(403);
    expect((await b.request.post(reviews,{headers,data:evaluation})).status()).toBe(201);
    expect((await b.request.post(reviews,{headers,data:evaluation})).status()).toBe(409);
    const edited={...evaluation,good:"직접 확인한 결과를 평가에 다시 적었습니다."};
    expect((await b.request.put(reviews,{headers,data:edited})).status()).toBe(200);
    const [review]=(await (await anon.request.get(reviews)).json()).reviews;
    expect(review).toMatchObject({good:edited.good,editCount:1,helpfulCount:0});
    const helpful={reviewId:review.id,marked:true};
    expect((await b.request.patch(reviews,{headers,data:helpful})).status()).toBe(403);
    expect((await a.request.patch(reviews,{headers,data:helpful})).status()).toBe(200);
    expect((await a.request.patch(reviews,{headers,data:helpful})).status()).toBe(200);
    expect((await (await b.request.get(reviews)).json()).reviews[0]).toMatchObject({helpfulCount:1,mine:true});
    expect((await a.request.patch(reviews,{headers,data:{...helpful,marked:false}})).status()).toBe(200);
    const page=await b.newPage();
    await page.goto("/ideas/"+idea.id);
    await expect(page.getByText(edited.good,{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByText(edited.good,{exact:true})).toBeVisible();
    expect((await b.request.post("/api/auth/logout",{headers,data:{}})).status()).toBe(200);
    expect((await b.request.post("/api/auth/login",{headers,data:{email:emailB,password:passwordB}})).status()).toBe(200);
    expect((await (await b.request.get(reviews)).json()).reviews[0]).toMatchObject({good:edited.good,mine:true,editCount:1});
    expect((await b.request.delete(reviews,{headers})).status()).toBe(200);
    expect((await (await anon.request.get(reviews)).json()).reviews).toEqual([]);
    expect((await (await anon.request.get(path)).json()).idea.evaluations).toBe(0);
    expect((await a.request.delete(path,{headers})).status()).toBe(200);
    expect((await b.request.get(path)).status()).toBe(404);
    expect((await a.request.post(path,{headers,data:{}})).status()).toBe(200);
    expect((await anon.request.get(path)).status()).toBe(200);
    const samples=(await (await anon.request.get("/api/ideas")).json()).ideas.filter((item:{sample?:{allowReviews:boolean}})=>item.sample);
    expect(samples.length).toBeGreaterThanOrEqual(10);
    for(const sample of samples.filter((item:{sample:{allowReviews:boolean}})=>!item.sample.allowReviews)){
      expect((await b.request.post("/api/ideas/"+sample.id+"/reviews",{headers,data:evaluation})).status()).toBe(403);
    }
  } finally {
    if(path) await a.request.delete(path,{headers});
    await Promise.all([a.close(),b.close(),anon.close()]);
  }
});
