/** Opt-in: exercises the ACTUAL configured Supabase project, never a UI fixture. */
import {test,expect} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import type {Database} from "../src/lib/supabase/database.types";

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const emailA=process.env.PROOF_TEST_USER_A_EMAIL;
const passwordA=process.env.PROOF_TEST_USER_A_PASSWORD;
const emailB=process.env.PROOF_TEST_USER_B_EMAIL;
const passwordB=process.env.PROOF_TEST_USER_B_PASSWORD;
const enabled=process.env.PROOF_RUN_CONNECTED_TESTS==="1" && !!url && !!key && !!emailA && !!passwordA && !!emailB && !!passwordB;
const content={title:"실제 RLS 권한 확인 아이디어",problem:"두 사용자가 동일한 서버 데이터에 접근하는 권한을 확인합니다.",solution:"작성자만 수정할 수 있도록 PostgreSQL RLS를 적용합니다.",category:"생산성"};

test("실제 Supabase RLS: 익명·A·B 공개/초안/작성자 위조/수정·삭제 허용과 거부",async()=>{
  test.skip(!enabled,"Supabase 프로젝트와 확인된 전용 계정 2개 설정 후 PROOF_RUN_CONNECTED_TESTS=1로 실행하세요.");
  const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
  const a=createClient<Database>(url!,key!,options),b=createClient<Database>(url!,key!,options),anon=createClient<Database>(url!,key!,options);
  const authA=await a.auth.signInWithPassword({email:emailA!,password:passwordA!});
  const authB=await b.auth.signInWithPassword({email:emailB!,password:passwordB!});
  expect(authA.error).toBeNull();expect(authB.error).toBeNull();
  expect(authA.data.user?.id).not.toBe(authB.data.user?.id);
  const ids:string[]=[];
  try {
    for(const visibility of ["published","draft"] as const) {
      const created=await a.from("ideas").insert({...content,visibility}).select("id,author_id").single();
      expect(created.error).toBeNull();expect(created.data?.author_id).toBe(authA.data.user!.id);
      ids.push(created.data!.id);
    }
    expect((await anon.from("ideas").select("id").in("id",ids)).data?.map(i=>i.id)).toEqual([ids[0]]);
    expect((await b.from("ideas").select("id").in("id",ids)).data?.map(i=>i.id)).toEqual([ids[0]]);
    expect((await a.from("ideas").select("id").in("id",ids)).data).toHaveLength(2);
    expect((await anon.from("ideas").insert(content)).error?.code).toBe("42501");
    expect((await anon.from("ideas").select("legacy_source_id").eq("id",ids[0])).error?.code).toBe("42501");
    expect((await a.from("ideas").select("legacy_source_id").eq("id",ids[0])).error?.code).toBe("42501");
    const spoof={...content,author_id:authB.data.user!.id};
    // Unknown ownership columns are sent deliberately to verify DB grants, not TS types.
    const forged = await fetch(`${url}/rest/v1/ideas`, {method:"POST",headers:{apikey:key!,Authorization:`Bearer ${authA.data.session!.access_token}`,"Content-Type":"application/json"},body:JSON.stringify(spoof)});
    expect(forged.status).toBe(403);
    const ownershipChange = await fetch(`${url}/rest/v1/ideas?id=eq.${ids[0]}`, {method:"PATCH",headers:{apikey:key!,Authorization:`Bearer ${authA.data.session!.access_token}`,"Content-Type":"application/json"},body:JSON.stringify({author_id:authB.data.user!.id})});
    expect(ownershipChange.status).toBe(403);
    expect((await b.from("ideas").update({title:"타인이 시도한 잘못된 수정"}).eq("id",ids[0]).select("id")).data).toEqual([]);
    expect((await b.from("ideas").delete().eq("id",ids[0]).select("id")).data).toEqual([]);
    expect((await a.from("ideas").select("title").eq("id",ids[0]).single()).data?.title).toBe(content.title);
    expect((await a.from("ideas").update({title:"실제 작성자가 수정한 아이디어"}).eq("id",ids[0]).select("id")).data).toHaveLength(1);
    expect((await anon.from("ideas").select("title").eq("id",ids[0]).single()).data?.title).toBe("실제 작성자가 수정한 아이디어");
    expect((await b.from("profiles").update({display_name:"Other owner edit"}).eq("id",authA.data.user!.id).select("id")).data).toEqual([]);
    const deleted=await a.from("ideas").delete().eq("id",ids[0]).select("id");expect(deleted.data).toHaveLength(1);
    expect((await anon.from("ideas").select("id").eq("id",ids[0])).data).toEqual([]);
  } finally {
    if(ids.length)await a.from("ideas").delete().in("id",ids);
    await Promise.all([a.auth.signOut({scope:"local"}),b.auth.signOut({scope:"local"})]);
  }
});

test("실제 서버 Auth: 두 브라우저 조회·본인 수정·타인 거부·로그아웃 후 차단",async({browser,baseURL})=>{
  test.skip(!enabled,"실제 Supabase 연결·이메일 확인 계정 설정 전에는 실행하지 않습니다.");
  const a=await browser.newContext({baseURL}),b=await browser.newContext({baseURL}),anon=await browser.newContext({baseURL});
  const headers={Origin:new URL(baseURL!).origin};
  let id:string|undefined;
  try {
    expect((await a.request.post("/api/auth/login",{headers,data:{email:emailA,password:passwordA}})).status()).toBe(200);
    expect((await b.request.post("/api/auth/login",{headers,data:{email:emailB,password:passwordB}})).status()).toBe(200);
    const created=await a.request.post("/api/ideas",{headers,data:{...content,visibility:"published"}});
    expect(created.status()).toBe(201);id=(await created.json()).idea.id;
    const path=`/api/ideas/${id}`;
    expect((await anon.request.get(path)).status()).toBe(200);
    expect((await b.request.patch(path,{headers,data:{...content,visibility:"published"}})).status()).toBe(403);
    expect((await b.request.delete(path,{headers})).status()).toBe(403);
    expect((await anon.request.post("/api/ideas",{headers,data:content})).status()).toBe(401);
    expect((await a.request.post("/api/ideas",{headers,data:{...content,author_id:"00000000-0000-0000-0000-000000000000"}})).status()).toBe(400);
    expect((await a.request.patch(path,{headers,data:{...content,title:"다른 브라우저에서도 보이는 수정",visibility:"published"}})).status()).toBe(200);
    const pageB=await b.newPage();await pageB.goto(`/ideas/${id}`);
    await expect(pageB.getByRole("heading",{name:"다른 브라우저에서도 보이는 수정",exact:true})).toBeVisible();
    const reviews = path + "/reviews";
    const activityBefore = await b.request.get("/api/auth/activity");
    expect(activityBefore.status()).toBe(200);
    const previousActivity = await activityBefore.json();
    const evaluation = {needed:"필요함",purchase:"구매/사용할 생각 있음",price:0,good:"두 계정에서 평가 내역을 볼 수 있습니다.",improve:"사용 흐름 설명을 조금 더 추가하면 좋겠습니다.",deep:false};
    expect((await anon.request.post(reviews,{headers,data:evaluation})).status()).toBe(401);
    expect((await a.request.post(reviews,{headers,data:evaluation})).status()).toBe(403);
    expect((await b.request.post(reviews,{headers,data:evaluation})).status()).toBe(201);
    expect((await b.request.post(reviews,{headers,data:evaluation})).status()).toBe(409);
    const publicResponse = await anon.request.get(reviews);
    expect(publicResponse.status()).toBe(200);
    const [review] = (await publicResponse.json()).reviews;
    expect(review).toMatchObject({mine:false,helpfulCount:0});
    await pageB.reload();
    await expect(pageB.getByText(evaluation.good, {exact:true})).toBeVisible();
    await expect(pageB.getByRole("button", {name:"평가를 남겼어요"})).toBeDisabled();
    const helpful = {reviewId:review.id,marked:true};
    expect((await b.request.patch(reviews,{headers,data:helpful})).status()).toBe(403);
    expect((await a.request.patch(reviews,{headers,data:helpful})).status()).toBe(200);
    expect((await a.request.patch(reviews,{headers,data:helpful})).status()).toBe(200);
    const reviewed = await b.request.get(reviews);
    expect(reviewed.status()).toBe(200);
    expect((await reviewed.json()).reviews).toMatchObject([{id:review.id,mine:true,helpfulCount:1,marked:false}]);
    const detail = await anon.request.get(path);
    expect((await detail.json()).idea).toMatchObject({evaluations:1,purchase:100,positive:100});
    const activity = await b.request.get("/api/auth/activity");
    expect(await activity.json()).toMatchObject({reputation:previousActivity.reputation + 15, helpful:previousActivity.helpful + 1});
    expect((await a.request.patch(reviews,{headers,data:{...helpful,marked:false}})).status()).toBe(200);
    expect((await a.request.delete(path,{headers})).status()).toBe(200);id=undefined;
    expect((await b.request.get(path)).status()).toBe(404);
    expect((await a.request.post("/api/auth/logout",{headers,data:{}})).status()).toBe(200);
    expect((await a.request.post("/api/ideas",{headers,data:content})).status()).toBe(401);
  } finally {
    if(id)await a.request.delete(`/api/ideas/${id}`,{headers});
    await Promise.all([a.close(),b.close(),anon.close()]);
  }
});
