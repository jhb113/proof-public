import { test, expect } from "@playwright/test";
import { fixtureUser } from "./helpers/backend-fixture";

const ideaId = "db-cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const reviewId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("replies are refused from another origin", async ({request}) => {
  const response = await request.post(`/api/ideas/${ideaId}/reviews/respond`, {headers: {Origin: "https://evil.test"}, data: {reviewId, reply: "고마워요", applied: true}});
  expect(response.status()).toBe(403);
});

test("the creator replies to a review and marks it as acted on (UI fixture)", async ({page}) => {
  const review = {
    id: reviewId, ideaId, author: "도윤", mine: false, helpfulCount: 0, marked: false, canEdit: false, canDelete: false,
    needed: "필요함", purchase: "가격에 따라 고려", price: 25000, deep: false,
    good: "지금 쓰는 화분을 그대로 쓸 수 있어 좋아요.", improve: "불빛이 밤에 거슬리지 않으면 좋겠어요.",
    authorWork: "꽃집 운영 5년", creatorReply: null as string | null, appliedAt: null as string | null, canRespond: true,
  };
  const idea = {
    id: ideaId, source: "database", authorId: fixtureUser.id, creator: fixtureUser.displayName, title: "물 줄 때를 알려주는 화분 받침",
    summary: "물 줄 때를 불빛으로 알려주는 받침", problem: "출장 다녀왔더니 몬스테라 잎이 다 처져 있었어요.", solution: "흙이 마르면 불빛으로 알려주는 받침입니다.",
    category: "생활", visibility: "published", targetAudience: "식물을 처음 키우는 1인 가구", developmentStage: "idea",
    image: "/images/photo-1497215728101-856f4ea42174.jpg", description: "", registeredAt: "2026-12-01", updatedAt: "2026-12-01T00:00:00Z",
    evaluations: 1, positive: 1, purchase: 0, likes: 0, comments: 0, score: 0, deepReviews: 0, eligible: false, revision: 1, version: 1, mediaPaths: [],
  };
  const sent: unknown[] = [];
  await page.route("**/api/auth/session", route => route.fulfill({json: {configured: true, user: fixtureUser}}));
  await page.route("**/api/ideas", route => route.fulfill({json: {configured: true, ideas: [idea]}}));
  await page.route(`**/api/ideas/${ideaId}`, route => route.fulfill({json: {idea}}));
  await page.route(`**/api/ideas/${ideaId}/reviews`, route => route.fulfill({json: {reviews: [review]}}));
  await page.route(`**/api/ideas/${ideaId}/reviews/respond`, async route => {
    const body = route.request().postDataJSON() as {reply: string | null; applied: boolean};
    sent.push(body);
    review.creatorReply = body.reply;
    review.appliedAt = body.applied ? "2026-12-11T00:00:00Z" : null;
    return route.fulfill({json: {saved: true}});
  });

  await page.goto(`/ideas/${ideaId}`);
  const card = page.locator(".evidence-review").filter({hasText: review.good});
  await expect(card.getByText("현업 · 꽃집 운영 5년")).toBeVisible();
  await card.getByRole("button", {name: "답글 달기"}).click();
  await card.getByLabel("창작자 답글").fill("밤에는 불빛을 줄이는 모드를 넣어볼게요.");
  await card.getByLabel("이 의견을 반영했어요").check();
  await card.getByRole("button", {name: "답글 저장"}).click();
  await expect(card.getByText("창작자가 이 의견을 반영했어요")).toBeVisible();
  await expect(card.getByText("밤에는 불빛을 줄이는 모드를 넣어볼게요.")).toBeVisible();
  expect(sent[0]).toEqual({reviewId, reply: "밤에는 불빛을 줄이는 모드를 넣어볼게요.", applied: true});

  await card.getByRole("button", {name: "반영했어요 ✓"}).click();
  await expect(card.getByText("창작자가 이 의견을 반영했어요")).toHaveCount(0);
  expect(sent[1]).toEqual({reviewId, reply: "밤에는 불빛을 줄이는 모드를 넣어볼게요.", applied: false});

  review.canRespond = false;
  await page.reload();
  await expect(card.getByText("밤에는 불빛을 줄이는 모드를 넣어볼게요.")).toBeVisible();
  await expect(card.getByRole("button", {name: "답글 수정"})).toHaveCount(0);
});

test("a profile can say what the person does for work (UI fixture)", async ({page}) => {
  let saved: Record<string, unknown> | null = null;
  await page.route("**/api/auth/session", route => route.fulfill({json: {configured: true, user: fixtureUser}}));
  await page.route("**/api/profile/me", async route => {
    if (route.request().method() === "PATCH") { saved = route.request().postDataJSON(); return route.fulfill({json: {ok: true}}); }
    return route.fulfill({json: {profile: {id: fixtureUser.id, name: fixtureUser.displayName, bio: "", isPublic: true, reputationTier: "Newcomer",
      workLabel: (saved?.workLabel as string | null) ?? null}, ideas: [], reviews: [], owner: true, email: fixtureUser.email, confirmed: true, rewards: null}});
  });
  await page.goto("/profile/me");
  await page.getByLabel("현업 소개").fill("카페 운영 6년");
  await page.getByRole("button", {name: "프로필 저장"}).click();
  await expect(page.getByText("현업 · 카페 운영 6년")).toBeVisible();
  expect(saved).toMatchObject({workLabel: "카페 운영 6년", isPublic: true});
});
