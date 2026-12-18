import { expect, test, type Page } from "@playwright/test";

import { legacyRichContent, validateRichContent, type RichDocument, type RichNode } from "../src/lib/ideas/rich-content";
import type { DatabaseIdea } from "../src/lib/ideas/types";
import { fixtureUser, installBackendFixture } from "./helpers/backend-fixture";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z4nUAAAAASUVORK5CYII=", "base64");
const bodyPath = (sequence: number) => `${fixtureUser.id}/00000000-0000-4000-8000-${sequence.toString(16).padStart(12,"0")}.png`;

async function completeBasics(page: Page, title = "이미지 순서가 유지되는 모듈형 도구") {
  await page.getByLabel("아이디어 이름").fill(title);
  await page.getByLabel("한 줄 소개").fill("필요한 모듈을 순서대로 조합하는 작업 도구");
  await page.getByLabel("대상 사용자").fill("작업 공간을 자주 바꾸는 개인 사용자");
  await page.getByLabel("해결하려는 문제").fill("작업 도구가 흩어져 매번 배치를 다시 해야 하는 불편이 있습니다.");
  await page.getByLabel("제안하는 해결 방법").fill("자석식 모듈을 원하는 순서로 연결해 작업 환경을 빠르게 구성합니다.");
}

async function uploadBodyImage(page: Page, name: string, expectedCount: number) {
  await page.getByLabel("본문 이미지 선택", {exact:true}).setInputFiles({name,mimeType:"image/png",buffer:png});
  await expect(page.locator(".idea-editor-image")).toHaveCount(expectedCount);
  await expect(page.locator(".idea-editor-upload-overlay")).toHaveCount(0);
}

async function installPhotoMediaRoute(page:Page, mediaUrls:Record<string,string>, failFirst=false) {
  await page.unroute("**/api/ideas/media*");
  let uploads=0;
  await page.route("**/api/ideas/media*",async route=>{
    if(route.request().method()==="GET") {
      const requestUrl=new URL(route.request().url());
      return route.fulfill({json:{urls:Object.fromEntries(requestUrl.searchParams.getAll("path").flatMap(path=>mediaUrls[path] ? [[path,mediaUrls[path]]] : []))}});
    }
    uploads+=1;
    if(failFirst && uploads===1)return route.fulfill({status:503,json:{error:"테스트용 일시적 업로드 오류"}});
    const path=bodyPath(500+uploads);
    const url="/images/photo-1497215728101-856f4ea42174.jpg";
    mediaUrls[path]=url;
    return route.fulfill({status:201,json:{path,url}});
  });
}

function flatten(nodes:RichNode[]) {
  const result:RichNode[]=[];
  const visit=(node:RichNode)=>{result.push(node);node.content?.forEach(visit);};
  nodes.forEach(visit);
  return result;
}

function seededIdea(content: RichDocument, coverPath: string, mediaUrlsByPath: Record<string,string>): DatabaseIdea {
  return {
    id:"db-22222222-2222-4222-8222-222222222222",source:"database",authorId:fixtureUser.id,creator:fixtureUser.displayName,
    title:"이미지 교체 회귀 테스트",summary:"이미지를 독립적으로 교체하는 아이디어",targetAudience:"상세 편집기를 사용하는 창작자",
    developmentStage:"아이디어 구상",problem:"이미지 하나를 바꿀 때 다른 콘텐츠가 사라지는 문제가 있습니다.",
    solution:"각 이미지의 안정적인 식별자로 선택한 이미지만 교체합니다.",category:"생산성",visibility:"published",
    description:"이미지 교체 회귀 테스트",image:mediaUrlsByPath[coverPath],registeredAt:"2026-11-21",updatedAt:"2026-11-21",
    evaluations:0,positive:0,purchase:0,likes:0,comments:0,score:0,deepReviews:0,eligible:false,
    richContent:content,coverPath,mediaPaths:Object.keys(mediaUrlsByPath),mediaUrls:Object.values(mediaUrlsByPath),mediaUrlsByPath,
    revision:1,version:1,
  };
}

test("리치 콘텐츠는 24장 경계를 지키고 실행 노드·외부 이미지·unsafe link를 거부", () => {
  const legacy=legacyRichContent("기존 상세 텍스트",[bodyPath(31),bodyPath(32)]);
  expect(legacy.content.filter(node=>node.type==="image").map(node=>node.attrs?.id)).toEqual([expect.any(String),expect.any(String)]);
  const images = Array.from({length:24},(_,index)=>({
    type:"image",attrs:{path:bodyPath(index+1),id:`image-${index+1}`,alt:"",caption:"",width:100,align:"center"},
  }));
  expect(validateRichContent({type:"doc",content:images}).data).toBeDefined();
  expect(validateRichContent({type:"doc",content:[...images,{type:"image",attrs:{path:bodyPath(25)}}]}).error).toContain("이미지 24개");
  expect(validateRichContent({type:"doc",content:[{type:"script",content:[{type:"text",text:"alert(1)"}]}]}).error).toBeTruthy();
  expect(validateRichContent({type:"doc",content:[{type:"image",attrs:{path:bodyPath(1),src:"https://evil.test/x.png"}}]}).error).toBeTruthy();
  expect(validateRichContent({type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"위험 링크",marks:[{type:"link",attrs:{href:"javascript:alert(1)"}}]}]}]}).error).toBeTruthy();
});

test("글→이미지→글→이미지 순서를 저장하고 공개 화면에서 재조회한다 (UI fixture, Supabase/RLS 아님)", async ({page}) => {
  const state=await installBackendFixture(page);
  await page.goto("/ideas/new");
  await completeBasics(page);
  const editor=page.locator(".idea-editor-content");
  await editor.fill("첫 번째 설명 문단");
  await uploadBodyImage(page,"first.png",1);
  await page.locator(".idea-editor-image").last().click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("두 이미지 사이의 설명 문단");
  await uploadBodyImage(page,"second.png",2);

  await page.getByRole("button",{name:"아이디어 공개하기"}).click();
  await expect(page.getByRole("heading",{name:"이미지 순서가 유지되는 모듈형 도구",exact:true})).toBeVisible();
  expect(state.ideas).toHaveLength(1);
  const nodes=state.ideas[0].richContent?.content ?? [];
  const meaningful=nodes.filter(node=>node.type==="image" || node.type==="paragraph" && node.content?.some(child=>child.text));
  expect(meaningful.map(node=>node.type)).toEqual(["paragraph","image","paragraph","image"]);
  expect(meaningful[0].content?.[0].text).toContain("첫 번째 설명 문단");
  expect(meaningful[2].content?.[0].text).toContain("두 이미지 사이의 설명 문단");

  const publicDocument=page.locator(".rich-document").last();
  const publicNodes=publicDocument.locator(":scope > p, :scope > figure");
  expect(await publicDocument.evaluate(element=>[...element.children]
    .filter(child=>child.tagName==="FIGURE" || Boolean(child.textContent?.trim()))
    .map(child=>child.tagName))).toEqual(["P","FIGURE","P","FIGURE"]);
  await expect(publicNodes.nth(0)).toContainText("첫 번째 설명 문단");
  await expect(publicNodes.nth(1)).toHaveClass(/rich-image/);
  await expect(publicNodes.nth(2)).toContainText("두 이미지 사이의 설명 문단");
  await expect(publicNodes.nth(3)).toHaveClass(/rich-image/);
});

test("식별자 없는 기존 본문 이미지와 대표 이미지를 각각 교체해도 나머지 본문을 유지한다 (UI fixture, Supabase/RLS 아님)", async ({page}) => {
  const state=await installBackendFixture(page);
  const first=bodyPath(101), second=bodyPath(102), cover=bodyPath(103);
  const urls={[first]:"/project-fallback.svg?seed=first",[second]:"/project-fallback.svg?seed=second",[cover]:"/project-fallback.svg?seed=cover"};
  Object.assign(state.mediaUrls,urls);
  const content:RichDocument={type:"doc",content:[
    {type:"paragraph",content:[{type:"text",text:"교체 전에도 남아야 하는 본문"}]},
    {type:"image",attrs:{path:first,alt:"첫 이미지",caption:"첫 설명",width:75,align:"center"}},
    {type:"paragraph",content:[{type:"text",text:"두 이미지 사이 본문"}]},
    {type:"image",attrs:{path:second,alt:"둘째 이미지",caption:"둘째 설명",width:100,align:"center"}},
  ]};
  state.ideas.push(seededIdea(content,cover,urls));

  await page.goto(`/ideas/${state.ideas[0].id}/edit`);
  await expect(page.locator(".idea-editor-image")).toHaveCount(2);
  await page.locator(".idea-editor-image").first().click();
  const chooserPromise=page.waitForEvent("filechooser");
  await page.getByLabel("이미지 교체").click();
  const chooser=await chooserPromise;
  await chooser.setFiles({name:"replacement.png",mimeType:"image/png",buffer:png});
  await expect(page.locator(".idea-editor-upload-overlay")).toHaveCount(0);

  await page.getByLabel("대표 이미지 선택").setInputFiles({name:"new-cover.png",mimeType:"image/png",buffer:png});
  await expect(page.getByRole("status").filter({hasText:"대표 이미지 업로드"})).toHaveCount(0);
  await page.getByLabel("변경 사유").fill("본문 이미지 하나와 대표 이미지만 교체했습니다.");
  await page.getByRole("button",{name:"저장하기",exact:true}).click();
  await expect(page.getByText("두 이미지 사이 본문",{exact:true})).toBeVisible();

  const saved=state.ideas[0];
  const savedImages=(saved.richContent?.content ?? []).filter(node=>node.type==="image").map(node=>String(node.attrs?.path));
  expect(savedImages).toHaveLength(2);
  expect(savedImages).toContain(second);
  expect(savedImages).not.toContain(first);
  expect(saved.coverPath).toBeTruthy();
  expect(saved.coverPath).not.toBe(cover);
  expect(saved.coverPath).not.toBe(savedImages[0]);
  expect(saved.richContent?.content.some(node=>node.content?.some(child=>child.text==="교체 전에도 남아야 하는 본문"))).toBe(true);
});

test("자동 임시 저장은 새로고침 뒤 사용자가 선택해 복원한다 (UI fixture, Supabase/RLS 아님)", async ({page}) => {
  const state=await installBackendFixture(page);
  await page.goto("/ideas/new");
  await page.getByLabel("아이디어 이름").fill("새로고침 뒤 복원할 임시 아이디어");
  await page.locator(".idea-editor-content").fill("새로고침 뒤에도 복원할 자유 상세 내용");
  await expect(page.getByRole("status").filter({hasText:"계정에 임시 저장했어요"})).toBeVisible({timeout:5000});
  expect(state.drafts.new).toBeTruthy();

  await page.reload();
  await expect(page.getByRole("button",{name:"임시 저장본 불러오기"})).toBeVisible();
  await page.getByRole("button",{name:"임시 저장본 불러오기"}).click();
  await expect(page.getByLabel("아이디어 이름")).toHaveValue("새로고침 뒤 복원할 임시 아이디어");
  await expect(page.locator(".idea-editor-content")).toContainText("새로고침 뒤에도 복원할 자유 상세 내용");
  await expect(page.getByRole("status").filter({hasText:"임시 저장본을 불러왔어요"})).toBeVisible();
});

test("데스크톱 서식·링크·목록·표와 undo/redo가 저장 JSON에 유지된다 (UI fixture, Supabase/RLS 아님)", async ({page}) => {
  await page.setViewportSize({width:1440,height:1100});
  const state=await installBackendFixture(page);
  await installPhotoMediaRoute(page,state.mediaUrls);
  await page.goto("/ideas/new");
  await completeBasics(page,"서식이 유지되는 프로젝트 상세 편집기");
  const editor=page.locator(".idea-editor-content");
  await editor.fill("굵은 참고 링크");
  await editor.press("Control+A");
  await page.getByLabel("굵게").click();
  page.once("dialog",dialog=>void dialog.accept("https://example.com/reference"));
  await page.getByLabel("링크",{exact:true}).click();
  await editor.press("Control+End");
  await editor.press("Enter");
  await editor.type("첫 번째 검토 항목");
  await page.getByLabel("글머리 기호 목록").click();
  await editor.press("Control+End");
  await editor.press("Enter");
  await editor.press("Enter");
  await uploadBodyImage(page,"desktop-product.png",1);
  await page.locator(".idea-editor-image").click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.getByLabel("표 추가").click();
  await expect(editor.locator("table")).toHaveCount(1);
  await page.getByLabel("실행 취소").click();
  await expect(editor.locator("table")).toHaveCount(0);
  await page.getByLabel("다시 실행").click();
  await expect(editor.locator("table")).toHaveCount(1);
  await expect.poll(()=>state.drafts.new,{timeout:5000}).toBeTruthy();
  const draftContent=(state.drafts.new as {payload?:{content?:unknown}}).payload?.content;
  expect(validateRichContent(draftContent).error,JSON.stringify(draftContent)).toBeUndefined();

  await page.screenshot({path:"coverage/rich-editor-desktop-editor.png",fullPage:true});
  await page.getByRole("button",{name:"아이디어 공개하기"}).click();
  await expect(page.getByRole("heading",{name:"서식이 유지되는 프로젝트 상세 편집기",exact:true})).toBeVisible();
  const nodes=flatten(state.ideas[0].richContent?.content ?? []);
  const linked=nodes.find(node=>node.type==="text" && node.text==="굵은 참고 링크");
  expect(linked?.marks?.map(mark=>mark.type)).toEqual(expect.arrayContaining(["bold","link"]));
  expect(linked?.marks?.find(mark=>mark.type==="link")?.attrs?.href).toBe("https://example.com/reference");
  expect(nodes.some(node=>node.type==="bulletList")).toBe(true);
  expect(nodes.some(node=>node.type==="table")).toBe(true);
  await page.screenshot({path:"coverage/rich-editor-desktop-detail.png",fullPage:true});
});

test("모바일 이미지 업로드 실패 재시도와 크기·정렬 편집이 동작한다 (UI fixture, Supabase/RLS 아님)", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const state=await installBackendFixture(page);
  await installPhotoMediaRoute(page,state.mediaUrls,true);
  await page.goto("/ideas/new");
  await completeBasics(page,"모바일 이미지 편집이 쉬운 프로젝트");
  await page.locator(".idea-editor-content").fill("모바일에서도 유지되어야 하는 상세 설명");
  await page.getByLabel("본문 이미지 선택", {exact:true}).setInputFiles({name:"mobile-product.png",mimeType:"image/png",buffer:png});
  await expect(page.getByText("테스트용 일시적 업로드 오류",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"다시 시도",exact:true}).click();
  await expect(page.locator(".idea-editor-upload-overlay")).toHaveCount(0);
  const image=page.locator(".idea-editor-image");
  await image.click();
  await page.getByLabel("이미지 크기").selectOption("50");
  await page.getByLabel("오른쪽 정렬").click();
  await expect(image).toHaveClass(/is-right/);
  await expect(page.getByLabel("이미지 크기")).toHaveValue("50");
  const widthRatio=await image.evaluate(element=>element.getBoundingClientRect().width/(element.parentElement?.getBoundingClientRect().width ?? 1));
  expect(widthRatio).toBeCloseTo(0.5,1);
  const overflow=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>("body *")].flatMap(element=>{
    const box=element.getBoundingClientRect();
    return box.right>innerWidth+1 || box.left < -1 ? [{tag:element.tagName,className:element.className,left:box.left,right:box.right}] : [];
  }));
  expect(overflow,JSON.stringify(overflow)).toEqual([]);

  await page.screenshot({path:"coverage/rich-editor-mobile-editor.png",fullPage:true});
  await page.getByRole("button",{name:"아이디어 공개하기"}).click();
  await expect(page.getByRole("heading",{name:"모바일 이미지 편집이 쉬운 프로젝트",exact:true})).toBeVisible();
  const savedImage=flatten(state.ideas[0].richContent?.content ?? []).find(node=>node.type==="image");
  expect(savedImage?.attrs?.width).toBe(50);
  expect(savedImage?.attrs?.align).toBe("right");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:"coverage/rich-editor-mobile-detail.png",fullPage:true});
});
