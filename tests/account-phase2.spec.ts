import {expect,test} from "@playwright/test";
import {fixtureUser,installBackendFixture} from "./helpers/backend-fixture";

test("프로필 공개 범위 변경과 비밀번호 재인증 탈퇴 요청 (API fixture)",async({page})=>{
  test.skip(process.env.PROOF_TEST_DEMO==="1","공개 계정 화면 전용 검사입니다.");
  await installBackendFixture(page);
  const result={profile:{id:fixtureUser.id,name:"프로필 검증",bio:"아이디어 의견을 나눕니다.",isPublic:true},
    owner:true,email:"example@proof.test",confirmed:true,ideas:[],reviews:[],deletion:null as {status:string;requested_at:string}|null};
  await page.route("**/api/profile/me",async route=>{
    if(route.request().method()==="PATCH"){
      const body=route.request().postDataJSON();
      expect(body).toMatchObject({name:"새 닉네임",isPublic:false});
      Object.assign(result.profile,body);
      return route.fulfill({json:{ok:true}});
    }
    return route.fulfill({json:result});
  });
  await page.route("**/api/profile/deletion",async route=>{
    expect(route.request().postDataJSON()).toEqual({password:"mock-test-password"});
    result.deletion={status:"pending",requested_at:"2026-11-17"};
    return route.fulfill({status:201,json:{requestedAt:result.deletion.requested_at}});
  });
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.goto("/profile/me");
    await expect(page.getByRole("heading",{name:"프로필 수정"})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByLabel("닉네임").fill("새 닉네임");
  await page.getByLabel("공개 프로필").uncheck();
  await page.getByRole("button",{name:"프로필 저장"}).click();
  await expect(page.getByRole("heading",{name:"새 닉네임",exact:true})).toBeVisible();
  await page.getByText("계정 탈퇴 요청",{exact:true}).click();
  await page.getByLabel("현재 비밀번호").fill("mock-test-password");
  await page.getByRole("button",{name:"본인 확인 후 탈퇴 요청"}).click();
  await expect(page.getByText("탈퇴 요청 접수 · 2026-11-17")).toBeVisible();
});
