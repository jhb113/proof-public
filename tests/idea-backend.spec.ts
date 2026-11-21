import {test,expect} from "@playwright/test";
import {validateIdeaInput,databaseIdeaId,safeNextPath} from "../src/lib/ideas/types";
import {installBackendFixture,fixtureUser} from "./helpers/backend-fixture";

const valid={title:"함께 쓰는 집중 도구",problem:"공유 공간에서 소리 때문에 집중하기 어려운 문제가 있습니다.",solution:"소리 대신 빛으로 집중 시간을 알려주는 도구를 만듭니다.",category:"생산성",visibility:"published"};

test("IDEA 입력에서 작성자·서버 필드와 잘못된 ID·외부 리다이렉트를 거부",()=>{
  expect(validateIdeaInput(valid).data).toBeDefined();
  for(const extra of [{author_id:fixtureUser.id},{authorId:fixtureUser.id},{id:"spoof"},{legacy_source_id:"import"},{created_at:"2020"}]) expect(validateIdeaInput({...valid,...extra}).error).toBeTruthy();
  for(const input of [{...valid,title:"   "},{...valid,problem:"짧음"},{...valid,category:"anything"},{...valid,visibility:"admin"}])expect(validateIdeaInput(input).error).toBeTruthy();
  expect(databaseIdeaId("focus-timer")).toBeNull();
  expect(databaseIdeaId(`db-${fixtureUser.id}`)).toBe(fixtureUser.id);
  for(const target of ["//evil.test","https://evil.test","/\\evil.test","/\n/evil.test"])expect(safeNextPath(target)).toBe("/dashboard");
});

test("연결 전 서버 쓰기 차단과 CSRF·환경변수 미노출",async({request,baseURL})=>{
  const session=await request.get("/api/auth/session");
  const data=await session.json();
  expect(session.headers()["cache-control"]).toContain("no-store");
  const cross=await request.post("/api/ideas",{headers:{Origin:"https://evil.test"},data:valid});
  expect(cross.status()).toBe(403);
  test.skip(data.configured,"이 검사는 Supabase 미설정 서버에만 적용합니다.");
  for(const path of ["/api/ideas","/api/auth/signup","/api/auth/login"]) {
    const response=await request.post(path,{headers:{Origin:new URL(baseURL!).origin},data:valid});
    expect(response.status()).toBe(503);
    expect(JSON.stringify(await response.json())).not.toMatch(/sb_publishable_|sb_secret_|eyJ/);
  }
  for (const method of ["PATCH", "DELETE"] as const) {
    const response = await request.fetch(`/api/ideas/db-${fixtureUser.id}`, {method,headers:{Origin:new URL(baseURL!).origin,"Content-Type":"application/json"},data:valid});
    expect(response.status()).toBe(503);
  }
});

test("익명 작성 차단과 가입 확인 UI는 fixture로 검증",async({page})=>{
  await installBackendFixture(page,null);
  await page.goto("/ideas/new");
  await expect(page.getByRole("heading",{name:"로그인이 필요합니다"})).toBeVisible();
  await expect(page.getByLabel("아이디어 이름")).toHaveCount(0);
  await page.goto("/auth/signup");
  await page.getByLabel("사용자 이름").fill("테스트 사용자");
  await page.getByLabel("이메일",{exact:true}).fill("new@proof.test");
  await page.getByLabel("비밀번호",{exact:true}).fill("example-test-only-pass");
  await page.getByRole("button",{name:"이메일로 회원가입"}).click();
  await expect(page.getByText("가입 요청을 확인했습니다. 이메일로 받은 확인 링크를 열어주세요.",{exact:true})).toBeVisible();
  await expect(page.locator(".backend-error")).toHaveCount(0);
  await page.goto("/auth/login?error=confirmation&next=%2F%2Fevil.test");
  await expect(page.locator(".backend-error")).toContainText("이메일 확인 링크가 만료");
  await page.getByLabel("이메일",{exact:true}).fill("a@proof.test");
  await page.getByLabel("비밀번호",{exact:true}).fill("example-test-only-pass");
  await page.getByRole("button",{name:"이메일로 로그인"}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("DB 편집·삭제와 로그아웃은 기존 proof-v1 원문을 변경하지 않는다 (UI fixture)",async({page})=>{
  const state=await installBackendFixture(page);
  const original=JSON.stringify({ideas:[],reviews:[],likes:["focus-timer"],helpful:[],pledges:[],applications:[]});
  await page.addInitScript(value=>{if(!localStorage.getItem("proof-v1")) localStorage.setItem("proof-v1",value);},original);
  await page.goto("/ideas/new");
  await page.getByLabel("아이디어 이름").fill(valid.title);
  await page.getByLabel("한 줄 소개").fill("공유 공간을 위한 집중 도구");
  await page.getByLabel("대상 사용자").fill("공유 공간에서 일하는 사람");
  await page.getByLabel("어떤 불편을 해결하나요?").fill(valid.problem);
  await page.getByLabel("어떻게 해결할 수 있나요?").fill(valid.solution);
  await page.getByRole("button",{name:"아이디어 공개하기"}).click();
  await expect(page.getByRole("link",{name:"아이디어 수정",exact:true})).toBeVisible();
  const id=state.ideas[0].id;
  await page.getByRole("link",{name:"아이디어 수정",exact:true}).click();
  await page.getByLabel("아이디어 이름").fill("수정된 함께 쓰는 집중 도구");
  await page.getByLabel("변경 사유").fill("제목을 명확하게 다듬었습니다.");
  await page.getByRole("button",{name:"저장하기",exact:true}).click();
  await expect(page.getByRole("heading",{name:"수정된 함께 쓰는 집중 도구",exact:true})).toBeVisible();
  state.user={id:"22222222-2222-4222-8222-222222222222",displayName:"다른 사용자"};
  await page.goto(`/ideas/${id}/edit`);
  await expect(page.getByRole("heading",{name:"수정 권한이 없습니다"})).toBeVisible();
  state.user=fixtureUser;
  await page.goto(`/ideas/${id}/edit`);
  page.once("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:"삭제하기",exact:true}).click();
  await expect(page).toHaveURL(/\/ideas$/);
  expect(state.ideas[0].deletedAt).toBeTruthy();
  await page.goto(`/ideas/${id}/edit`);
  await page.getByRole("button",{name:"아이디어 복구"}).click();
  await expect(page.getByRole("button",{name:"저장하기",exact:true})).toBeVisible();
  expect(state.ideas[0].deletedAt).toBeUndefined();
  await page.getByRole("button",{name:"로그아웃",exact:true}).click();
  await expect(page.getByRole("link",{name:"로그인",exact:true})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem("proof-v1"))).toBe(original);
  await page.setViewportSize({width:390,height:844});
  for(const route of ["/auth/login","/auth/signup","/ideas/new"]) {
    await page.goto(route);await expect(page.locator("h1")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});
