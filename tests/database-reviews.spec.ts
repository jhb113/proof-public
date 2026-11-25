import {expect,test} from "@playwright/test";
import {parseReview} from "../src/lib/ideas/reviews";
import {fixtureUser,installBackendFixture} from "./helpers/backend-fixture";

const input = {needed:"필요함",purchase:"구매/사용할 생각 있음",price:1000,good:"구체적인 문제를 해결하는 도구예요.",improve:"사용 방법을 더 자세히 알려주세요.",deep:false};

test("평가 입력 검증은 위조 필드와 잘못된 값, 짧은 심층 평가를 거부", () => {
  expect(parseReview(input)).toEqual(input);
  for (const invalid of [{author_id:fixtureUser.id},{price:-1},{price:0.5},{deep:true},{needed:"other"},{good:"a".repeat(4001)}])
    expect(parseReview({...input,...invalid})).toBeNull();
});

test("공유 평가와 Helpful 쓰기는 다른 출처에서 차단된다", async ({request}) => {
  const url = "/api/ideas/db-cccccccc-cccc-4ccc-8ccc-cccccccccccc/reviews";
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    const response = await request.fetch(url, {method, headers:{Origin:"https://other.example"}, data:input});
    expect(response.status()).toBe(403);
  }
});

test("DB IDEA 평가와 Helpful은 API를 사용하며 proof-v1에 기록하지 않는다", async ({page}) => {
  const fixture = await installBackendFixture(page);
  const id = "db-cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  fixture.ideas.push({id,source:"database",authorId:"another-user",creator:"창작자",title:"공유 평가 테스트",problem:"문제입니다",solution:"해결 방법입니다",visibility:"published",updatedAt:"2026-11-14",registeredAt:"2026-11-14",category:"생산성",description:"공유 평가 테스트",image:"/images/photo-1497215728101-856f4ea42174.jpg",evaluations:1,purchase:0,positive:0,likes:0,comments:1,deepReviews:0,score:0,eligible:false});
  const otherId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const quality = {review_id:otherId,edit_count:0,status:"completed",total:75,specificity:10,reasoning:25,usefulness:30,relevance:10,explanation:"구체적인 제안과 실행 근거가 포함돼 있어요."};
  const reviews: ((typeof input) & {id:string;ideaId:string;author:string;mine:boolean;helpfulCount:number;marked:boolean;canEdit:boolean;canDelete:boolean;quality?:typeof quality})[] =
    [{...input,id:otherId,ideaId:id,author:"다른 평가자",mine:false,helpfulCount:0,marked:false,canEdit:false,canDelete:false,quality}];
  const revised = "직접 사용해 본 경험을 더 구체적으로 적었습니다.";
  await page.route("**/api/ideas/*/reviews", async route => {
    const method = route.request().method();
    if (method === "GET") return route.fulfill({json:{reviews}});
    if (method === "PATCH") {
      expect(route.request().postDataJSON()).toEqual({reviewId:otherId,marked:true});
      reviews[0] = {...reviews[0],marked:true,helpfulCount:1};
      return route.fulfill({json:{saved:true}});
    }
    if (method === "PUT") {
      expect(route.request().postDataJSON()).toEqual({...input,good:revised});
      reviews[1] = {...reviews[1],good:revised};
      return route.fulfill({json:{saved:true}});
    }
    if (method === "DELETE") {
      reviews.splice(1,1);
      return route.fulfill({json:{saved:true}});
    }
    expect(route.request().postDataJSON()).toEqual(input);
    reviews.push({...input,id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",ideaId:id,author:fixtureUser.displayName,mine:true,helpfulCount:0,marked:false,canEdit:true,canDelete:true});
    return route.fulfill({status:201,json:{saved:true}});
  });
  await page.goto("/ideas/" + id);
  await page.getByText("AI 평가 품질 75/100 · 고품질").click();
  await expect(page.getByText(quality.explanation)).toBeVisible();
  await page.getByRole("button",{name:"도움이 됐어요 0"}).click();
  await expect(page.getByRole("button",{name:"도움이 됐어요 1"})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"아이디어 평가하기"}).click();
  await page.getByRole("radio",{name:input.needed,exact:true}).check();
  await page.getByRole("radio",{name:input.purchase}).check();
  await page.getByLabel("적절한 가격 (원)").fill(String(input.price));
  await page.getByLabel("좋은 점").fill(input.good);
  await page.getByLabel("개선할 점").fill(input.improve);
  await page.getByRole("button",{name:"평가 제출하기"}).click();
  await expect(page.getByRole("button",{name:"평가를 남겼어요"})).toBeDisabled();
  await expect(page.getByText("내 평가",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"평가 수정",exact:true}).click();
  await expect(page.getByLabel("좋은 점")).toHaveValue(input.good);
  await page.getByLabel("좋은 점").fill(revised);
  await page.getByRole("button",{name:"평가 제출하기"}).click();
  await expect(page.getByText(revised,{exact:true})).toBeVisible();
  page.once("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:"평가 삭제",exact:true}).click();
  await expect(page.getByText(revised,{exact:true})).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("proof-v1"))).toBeNull();
});
