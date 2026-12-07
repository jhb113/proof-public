import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const baseURL = process.env.STITCH_QA_BASE_URL ?? "http://127.0.0.1:3060";
const applicationOrigin = new URL(baseURL).origin;
assert.match(applicationOrigin,/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/,"Screenshot fixture requires a local Proof server");
const referenceDir = resolve(process.env.STITCH_QA_REFERENCE ?? "../stitch-reference/stitch_proof_ui_ux_redesign");
const outputDir = resolve(process.env.STITCH_QA_OUTPUT ?? "../stitch-qa");
const remaining = process.argv.includes("--remaining");
const selectedScreens = new Set((process.env.STITCH_QA_SCREENS ?? "").split(",").filter(Boolean));
const loggedOutRoutes = new Set(["login", "signup", "recovery", "reset"]);
const demoURL = process.env.STITCH_QA_DEMO_URL ?? "http://127.0.0.1:3067";
assert.match(new URL(demoURL).origin,/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/,"Screenshot demo requires a local Proof server");
const referenceOnly = process.argv.includes("--reference-only");
const sizes = [{width:1440,height:1000}, {width:1024,height:900}, {width:390,height:844}, {width:360,height:780}];
const templates = new Set(["c._idea", "idea_2", "idea_1", "idea_3", "_1", "_4", "rep_mp", "_3", "funding_1", "funding_2", "funding_3", "marketplace_1", "marketplace_2", "investors_1", "investors_2"]);
const allowedReferenceHosts = new Set(["cdn.tailwindcss.com", "fonts.googleapis.com", "fonts.gstatic.com", "lh3.googleusercontent.com"]);
const fixtures = [
  ["모듈형 포커스 데스크 램프 & 이잉크 타이머", "김도윤", "테크·가전", "photo-1497215728101-856f4ea42174.jpg", 16, 81],
  ["1인 가구 주방용 무소음 수경 허브 가든", "김지수", "홈리빙", "photo-1507473885765-e6ed057f782c.jpg", 12, 67],
  ["세라믹 코팅 스마트 수분 트래킹 텀블러", "김도윤", "라이프스타일", "photo-1602143407151-7111542de6e8.jpg", 11, 55],
  ["로컬 우선 연구자용 문헌 연결 노트", "이지은", "생산성", "photo-1593062096033-9a26b09da705.jpg", 8, 50],
  ["유량 가이드가 내장된 브루잉 커피 저울", "박지우", "푸드", "photo-1495474472287-4d71bcdd2085.jpg", 6, 50],
].map(([title,creator,category,image,evaluations,purchase], index) => ({
  id: "db-cccccccc-cccc-4ccc-8ccc-" + String(index + 1).padStart(12,"0"),
  authorId: "aaaaaaaa-aaaa-4aaa-8aaa-" + String(index + 1).padStart(12,"0"),
  source:"database", title, creator, category, image:"/images/"+image,
  evaluations, purchase, comments:evaluations, positive:purchase, likes:0, deepReviews:0, score:0, eligible:false,
  visibility:"published", updatedAt:"2026-11-30T01:00:00Z", registeredAt:"2026-11-29", version:1,
  summary:index === 0 ? "책상 위 스마트폰 알림을 끄고, 손끝으로 돌리는 물리 다이얼 하나로 깊은 몰입을 시작하는 이잉크 포모도로 모듈입니다." :
    "일상에서 마주하는 작은 불편을 덜고, 실제 사용자의 피드백을 바탕으로 개선하는 아이디어입니다.",
  description:"일상에서 마주하는 작은 불편을 덜고 피드백을 바탕으로 개선하는 아이디어입니다.",
  problem:"재택근무자와 학생은 집중 타이머를 실행하다가 메신저 알림에 시선을 빼앗깁니다. 눈부신 LED 화면은 책상 위 시각적 피로를 유발합니다.",
  solution:"저전력 이잉크 디스플레이와 자석형 충전 구조를 적용했습니다. 상단 다이얼을 돌려 15분에서 90분 단위로 타이머를 설정합니다.",
  developmentStage:"프로토타입 제작",targetAudience:"집중할 때 휴대폰을 내려놓고 싶은 재택근무자와 학생",
}));
const first = fixtures[0];
const avatar = "/avatars/me.svg";
const referenceImagePaths = {
  "모듈형 포커스 데스크 램프와 이잉크 타이머":fixtures[0].image,
  "무소음 수경 허브 가든":fixtures[1].image,
  "스마트 수분 트래킹 텀블러":fixtures[2].image,
  "문헌 연결 노트":fixtures[3].image,
  "브루잉 커피 저울":fixtures[4].image,
};
const comparisonImages = new Set([avatar,...Object.values(referenceImagePaths)]);
const viewer = {id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName:"테스트 사용자", email:"fixture@example.com", emailConfirmed:true};
const reviews = [
  {id:"11111111-1111-4111-8111-111111111111",author:"이서윤",good:"직관적인 아날로그 다이얼이 좋습니다. 책상 위에 두었을 때 집중에 도움이 될 것 같아요.",
    improve:"램프를 모니터 옆에 둘 수 있도록 높이 조절 옵션도 살펴봐 주세요.",needed:"필요함",purchase:"구매/사용할 생각 있음",price:89000,helpfulCount:4},
  {id:"22222222-2222-4222-8222-222222222222",author:"김지수",good:"이잉크 화면을 책상 위 타이머에 적용하는 접근이 새롭습니다.",
    improve:"타이머가 끝날 때 소리 크기를 조절할 수 있으면 편할 것 같아요.",needed:"필요함",purchase:"가격에 따라 고려",price:79000,helpfulCount:2},
].map(review=>({...review,ideaId:first.id,mine:false,marked:false,editCount:0,updatedAt:first.updatedAt}));

function validation(idea) {
  const intent = Math.round(idea.evaluations * idea.purchase / 100);
  return {
    idea_id:idea.id.slice(3),idea_version:idea.version,reviewers:idea.evaluations,scored_reviews:0,high_quality_reviews:0,
    positive_intent_reviews:intent,purchase_percent:idea.purchase,quality_percent:null, badge_awarded:false,benefits_held:false,
    recheck_due_at:null,status:idea.evaluations >= 15 ? "quality_pending" : "collecting_reviews",
    reason:idea.evaluations >= 15 ? "quality_unscored" : "insufficient_reviewers",
  };
}

async function fixtureRoute(route, screen) {
  const url = new URL(route.request().url());
  const path = url.pathname.split("/").filter(Boolean);
  if (![applicationOrigin, new URL(demoURL).origin].includes(url.origin)) return route.abort();
  if (url.pathname === "/api/auth/session") return route.fulfill({json:{configured:true,user:loggedOutRoutes.has(screen) ? null : viewer}});
  if (url.pathname === "/api/auth/activity") return route.fulfill({json:{reviews:[],helpful:2,rewards:{rep:25,pending_mp:32,available_mp:0,entries:[]}}});
  if (url.pathname === "/api/profile/me") return route.fulfill({json:{profile:{id:viewer.id,name:viewer.displayName,bio:"테스트용 공개 프로필",isPublic:true,reputationTier:"Newcomer"},owner:true,email:viewer.email,confirmed:true,ideas:[],reviews:[],rewards:null}});
  if (url.pathname === "/api/ideas/editor-draft") return route.fulfill({json:{draft:null}});
  if (url.pathname === "/api/ideas") return route.fulfill({json:{configured:true,ideas:screen === "dashboard" ? [...fixtures, {...fixtures[1], id:"db-cccccccc-cccc-4ccc-8ccc-000000000006", authorId:viewer.id}, {...fixtures[2], id:"db-cccccccc-cccc-4ccc-8ccc-000000000007", authorId:viewer.id, visibility:"draft"}] : fixtures,recentReviewIds:[first.id,fixtures[1].id]}});
  if (path[1] === "ideas" && path[2]) {
    const idea = fixtures.find(item => item.id === path[2]);
    if (!idea) return route.fulfill({status:404,json:{error:"IDEA 없음"}});
    if (path[3] === "reviews") return route.fulfill({json:{
      reviews:idea.id === first.id ? reviews : [],validation:validation(idea),validationStatus:"available",
    }});
    return route.fulfill({json:{idea}});
  }
  return route.fulfill({status:404,json:{error:"테스트용 응답이 없습니다."}});
}

const references = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, "http://localhost").pathname;
    if(comparisonImages.has(path)) {
      const data=await readFile(resolve("public",path.slice(1)));
      const type=path.endsWith(".svg")?"image/svg+xml":"image/jpeg";
      return response.writeHead(200,{"content-type":type}).end(data);
    }
    const folder = path.split("/")[1];
    if (!templates.has(folder)) return response.writeHead(404).end();
    const data = await readFile(resolve(referenceDir,folder,"code.html"));
    response.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(data);
  } catch {
    response.writeHead(500).end("Reference HTML unavailable");
  }
});

async function loadVisual(page, url) {
  await page.goto(url,{waitUntil:"load",timeout:45000});
  await page.evaluate(() => Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,6000))]));
}

async function imageHealth(page) {
  return page.evaluate(() => ({
    width:document.documentElement.scrollWidth,
    viewport:innerWidth,
    missingImages:[...document.images].filter(img=>img.complete && !img.naturalWidth).length,
    totalImages:document.images.length,
    fonts:[...document.fonts].filter(font=>font.status==="loaded").map(font=>font.family).filter((font,index,items)=>items.indexOf(font)===index),
  }));
}

async function pairedScreenshot(browser, original, implementation, width, path, alternate = false) {
  const gap=24;
  const canvasWidth=width*2+gap*3;
  const page=await browser.newPage({viewport:{width:canvasWidth,height:1000}});
  const embed = image => "data:image/png;base64," + image.toString("base64");
  await page.setContent(`<!doctype html><html lang="ko"><meta charset="UTF-8"><style>
    * {box-sizing:border-box} body {background:#f2e8e3;color:#261814;font:600 15px system-ui;margin:${gap}px}
    main{display:grid;grid-template-columns:repeat(2,${width}px);gap:${gap}px}
    h1{font:700 16px system-ui;margin:0 0 12px} img{width:${width}px;display:block}
    </style><main><article><h1>Stitch 원본 · ${width}px${alternate?" · 누락 이미지만 비교용으로 대체":""}</h1><img src="${embed(original)}"></article>
    <article><h1>Proof 구현 · ${width}px · 시각 테스트용 데이터</h1><img src="${embed(implementation)}"></article></main></html>`);
  await page.screenshot({path,fullPage:true,timeout:45000});
  await page.close();
}

await mkdir(outputDir,{recursive:true});
await new Promise(resolve => references.listen(0,"127.0.0.1",resolve));
const referenceOrigin = "http://127.0.0.1:" + references.address().port;
let browser;
const findings = [];
try {
  browser = await chromium.launch({channel:"chrome"});
  const captures = sizes.map(async viewport => {
    const narrow=viewport.width<768;
    const screens = remaining ? [
      ["writer",narrow?"_4":"_1","/ideas/new"],
      ["dashboard",narrow?"_3":"rep_mp","/dashboard"],
      ["funding",narrow?"funding_3":"funding_1","/funding",true],
      ["funding-detail","funding_2","/funding/orbit-desk",true],
      ["marketplace",narrow?"marketplace_2":"marketplace_1","/marketplace",true],
      ["investors",narrow?"investors_2":"investors_1","/investors",true],
      ["home",null,"/"],
      ["profile",null,"/profile/me"],
      ["login",null,"/auth/login"],
      ["signup",null,"/auth/signup"],
      ["recovery",null,"/auth/forgot-password"],
      ["reset",null,"/auth/reset-password"],
      ["not-found",null,"/없는-페이지"],
      ["public-funding",null,"/funding"],
      ["marketplace-detail",null,"/marketplace/focus-timer",true],
      ["investor-detail",null,"/investors/orbit-desk",true],
    ] : [
      ["ideas",narrow?"idea_2":"c._idea","/ideas"],
      ["detail",narrow?"idea_3":"idea_1","/ideas/"+first.id],
    ];
    for(const [name,folder,path,demo] of screens) {
      if (selectedScreens.size && !selectedScreens.has(name)) continue;
      const prefix = name+"-"+viewport.width;
      let reference, original, geometry;
      if(folder) {
        const refPage = await browser.newPage({viewport});
        await refPage.route("**/*", route => {
          const url = new URL(route.request().url());
          return url.origin === referenceOrigin || allowedReferenceHosts.has(url.host) ? route.continue() : route.abort();
        });
        await loadVisual(refPage,referenceOrigin+"/"+folder+"/code.html");
        await refPage.locator("main").waitFor({state:"visible",timeout:10000});
        reference = await imageHealth(refPage);
        assert.equal(await refPage.locator("body").evaluate(element=>getComputedStyle(element).backgroundColor),
          "rgb(255, 251, 249)", "Reference Tailwind stylesheet must render");
        original = await refPage.screenshot({path:resolve(outputDir,prefix+"-stitch.png"),fullPage:true,animations:"disabled"});
        if(!remaining && !referenceOnly && reference.missingImages){
          await refPage.evaluate(async({paths,avatar})=>{
            for(const image of document.images){
              if(image.complete && !image.naturalWidth){
                image.removeAttribute("srcset");
                image.src=paths[image.alt] ?? avatar;
              }
            }
            await Promise.all([...document.images].map(image=>image.decode().catch(()=>{})));
          },{paths:referenceImagePaths,avatar});
          geometry=await refPage.screenshot({path:resolve(outputDir,prefix+"-stitch-layout.png"),fullPage:true,animations:"disabled"});
        }
        await refPage.close();
      }
      const finding = {screen:name,width:viewport.width,reference};
      findings.push(finding);
      if(referenceOnly) continue;

      const page = await browser.newPage({viewport});
      await page.route("**/api/**", route => fixtureRoute(route,name));
      await loadVisual(page,(demo ? demoURL : baseURL)+path);
      await page.locator("#proof-main :is(h1,h2)").first().waitFor({state:"visible",timeout:20000});
      if(!remaining) await page.getByRole("heading",{name:first.title,exact:true}).first().waitFor({state:"visible",timeout:20000});
      if(demo) await page.addStyleTag({content:"nextjs-portal{display:none}"});
      await page.evaluate(async()=> {
        const images = [...document.images];
        for (const image of images) image.loading = "eager";
        await Promise.race([
          Promise.allSettled([document.fonts.ready, ...images.map(image => image.decode())]),
          new Promise(resolve => setTimeout(resolve, 6000)),
        ]);
      });
      const implementation = await imageHealth(page);
      Object.assign(finding,{implementation});
      const actual = await page.screenshot({path:resolve(outputDir,prefix+"-proof.png"),fullPage:true,animations:"disabled"});
      if(original) await pairedScreenshot(browser,original,actual,viewport.width,resolve(outputDir,prefix+"-compare.png"));
      if(geometry) await pairedScreenshot(browser,geometry,actual,viewport.width,resolve(outputDir,prefix+"-layout-compare.png"),true);

      if (name === "detail") {
        const evaluation = page.getByRole("button",{name:/아이디어 평가하기|평가 남기기/}).first();
        if(await evaluation.isVisible() && await evaluation.isEnabled()){
          await evaluation.click();
          const dialog=page.getByRole("dialog");
          if(await dialog.isVisible()){
            await page.screenshot({path:resolve(outputDir,prefix+"-evaluation-proof.png"),animations:"disabled"});
            Object.assign(finding,{dialogOverflow:await dialog.evaluate(element=>element.scrollWidth-element.clientWidth)});
          }
        }
      }
      await page.close();
    }
  });
  const completed = await Promise.allSettled(captures);
  const failed = completed.find(result => result.status === "rejected");
  if (failed) throw failed.reason;
} finally {
  await browser?.close();
  references.close();
  findings.sort((a,b) => b.width-a.width || a.screen.localeCompare(b.screen));
  await writeFile(resolve(outputDir,referenceOnly?"reference-report.json":"report.json"),JSON.stringify(findings,null,2));
}
const overflow=findings.filter(({implementation,dialogOverflow})=>implementation?.width>implementation?.viewport+1 || dialogOverflow>1);
assert.deepEqual(overflow,[],"Horizontal overflow detected in implementation");
if(!referenceOnly) {
  const links=findings.map(item=>{
    const prefix=item.screen+"-"+item.width;
    const layoutLink=!remaining && item.reference?.missingImages?` · <a href="${prefix}-layout-compare.png">비교용 이미지 적용</a>`:"";
    const dialogLink=item.dialogOverflow!==undefined?` · <a href="${prefix}-evaluation-proof.png">평가 Dialog</a>`:"";
    return `<li><strong>${item.screen} · ${item.width}px</strong> · <a href="${prefix}-proof.png">구현</a>${item.reference ? ` · <a href="${prefix}-compare.png">원본 비교</a>` : ""}${layoutLink}${dialogLink}</li>`;
  }).join("\n");
  await writeFile(resolve(outputDir,"index.html"),`<!doctype html><html lang="ko"><meta charset="UTF-8">
    <title>Proof Stitch 화면 비교</title><style>body{max-width:850px;margin:48px auto;padding:0 20px;
    background:#fffbf9;color:#261814;font:16px/1.65 system-ui}li{margin:12px 0}a{color:#a83300}</style>
    <h1>Proof Stitch 화면 비교</h1>
    <p>Proof 화면의 콘텐츠는 검수용 API 데이터입니다. 원본의 외부 이미지가 로드되지 않는 경우,
    같은 검수용 이미지를 넣은 레이아웃 비교도 제공합니다.</p><ul>${links}</ul>
    <a href="report.json">가로 넘침 및 이미지 확인 결과</a></html>`);
}
const compared = findings.filter(finding => finding.reference).length;
console.log(referenceOnly ? `Captured ${compared} Stitch references in ${outputDir}` :
  `Captured ${findings.length} Proof layouts, including ${compared} Stitch comparisons, in ${outputDir}`);
