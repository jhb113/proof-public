import { expect, test, type Page } from "@playwright/test";
import type { AuthUser, DatabaseIdea } from "../src/lib/ideas/types";
import { earliestDeliveryDate, validateFundingApplication, validatePledgeInput, type FundingCampaign, type FundingEvent, type FundingPledge } from "../src/lib/funding/types";
import { fixtureUser, installBackendFixture } from "./helpers/backend-fixture";

/*
 * Browser-only API fixture for the FUNDING flow. It does NOT verify Supabase, RLS or the SQL functions;
 * those are covered by supabase/tests/funding_campaigns.test.sql.
 */
const operator: AuthUser = {id: "33333333-3333-4333-8333-333333333333", email: "operator@proof.test", displayName: "운영자"};
const backer: AuthUser = {id: "22222222-2222-4222-8222-222222222222", email: "b@proof.test", displayName: "후원자"};
const ideaUuid = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const idea: DatabaseIdea = {
  id: "db-" + ideaUuid, source: "database", authorId: fixtureUser.id, title: "펀딩으로 이어질 공개 아이디어",
  problem: "검증 배지가 없어도 펀딩 신청 흐름을 확인합니다.", solution: "운영자 심사 뒤에 발행합니다.", description: "공개 아이디어",
  creator: fixtureUser.displayName, category: "생산성", image: "/project-fallback.svg", visibility: "published",
  registeredAt: "2026-12-01", updatedAt: "2026-12-01", evaluations: 0, positive: 0, purchase: 0, deepReviews: 0,
  comments: 0, likes: 0, score: 0, eligible: false, version: 1, revision: 1,
};

async function installFundingFixture(page: Page, session: {user: AuthUser | null}) {
  const state = {campaigns: [] as FundingCampaign[], events: [] as (FundingEvent & {campaignId: string})[], pledges: [] as (FundingPledge & {backerId: string})[]};
  let sequence = 0;
  const id = () => `99999999-0000-4000-8000-${(++sequence).toString(16).padStart(12, "0")}`;
  const totals = (campaign: FundingCampaign) => {
    const reserved = state.pledges.filter(pledge => pledge.campaignId === campaign.id && pledge.status === "reserved");
    campaign.raised = reserved.reduce((sum, pledge) => sum + pledge.amount, 0);
    campaign.backers = new Set(reserved.map(pledge => pledge.backerId)).size;
    for (const reward of campaign.rewards) reward.reserved = reserved.filter(pledge => pledge.rewardId === reward.id).length;
    return campaign;
  };
  const event = (campaignId: string, actorRole: "creator" | "operator", action: string, toStatus: string, note: string | null = null) =>
    state.events.push({id: state.events.length + 1, campaignId, actorRole, action, fromStatus: null, toStatus, note, createdAt: new Date().toISOString()});
  const visible = (campaign: FundingCampaign) => campaign.status === "published" || campaign.creatorId === session.user?.id || session.user?.id === operator.id;
  await page.route(/\/api\/funding(\/|$|\?)/, async route => {
    const request = route.request();
    const parts = new URL(request.url()).pathname.split("/").slice(3);
    const user = session.user;
    const body = request.method() === "GET" ? null : request.postDataJSON();
    if (parts.length === 0) {
      if (request.method() === "GET") return route.fulfill({json: {configured: true, ready: true, campaigns: state.campaigns.filter(c => c.status === "published").map(totals)}});
      if (!user) return route.fulfill({status: 401, json: {error: "로그인 후 펀딩을 신청할 수 있습니다."}});
      const validated = validateFundingApplication(body);
      if (validated.error) return route.fulfill({status: 400, json: {error: validated.error}});
      const data = validated.data!;
      const campaign: FundingCampaign = {id: id(), ideaId: data.idea_id!, creatorId: user.id, creator: user.displayName, status: "submitted",
        title: data.title, summary: data.summary, plan: data.plan, schedule: data.schedule, materialUrls: data.material_urls,
        hasWorkingPrototype: data.has_working_prototype, prototypeEvidenceUrl: data.prototype_evidence_url, goalAmount: data.goal_amount,
        durationDays: data.duration_days, rewardDeliveryDate: data.reward_delivery_date, revision: 1, submittedAt: new Date().toISOString(),
        publishedAt: null, endsAt: null, updatedAt: new Date().toISOString(), raised: 0, backers: 0,
        rewards: data.rewards.map((reward, index) => ({id: id(), position: index + 1, title: reward.title, description: reward.description, price: reward.price, quantityLimit: reward.quantity_limit, reserved: 0})),
        idea: {title: idea.title, image: idea.image, category: idea.category}};
      state.campaigns.push(campaign);
      event(campaign.id, "creator", "submitted", "submitted");
      return route.fulfill({status: 201, json: {id: campaign.id}});
    }
    if (parts[0] === "mine") {
      if (!user) return route.fulfill({status: 401, json: {error: "로그인이 필요합니다."}});
      return route.fulfill({json: {ready: true, isOperator: user.id === operator.id,
        applications: state.campaigns.filter(c => c.creatorId === user.id).map(totals),
        pledges: state.pledges.filter(p => p.backerId === user.id).map(p => ({...p, campaignTitle: state.campaigns.find(c => c.id === p.campaignId)?.title}))}});
    }
    if (parts[0] === "review-queue") {
      if (user?.id !== operator.id) return route.fulfill({status: 403, json: {error: "운영자만 펀딩 심사 화면을 이용할 수 있습니다."}});
      return route.fulfill({json: {queue: state.campaigns.filter(c => c.status === "submitted").map(totals), decided: []}});
    }
    const campaign = state.campaigns.find(c => c.id === parts[0]);
    if (!campaign || !visible(campaign)) return route.fulfill({status: 404, json: {error: "펀딩을 찾을 수 없거나 열람 권한이 없습니다."}});
    const isCreator = user?.id === campaign.creatorId, isOperator = user?.id === operator.id;
    if (parts[1] === "review") {
      if (!isOperator || isCreator || campaign.status !== "submitted") return route.fulfill({status: 403, json: {error: "운영자만 펀딩 신청을 심사할 수 있습니다."}});
      campaign.status = body.decision === "approve" ? "approved" : body.decision === "reject" ? "rejected" : "changes_requested";
      campaign.revision += 1;
      event(campaign.id, "operator", campaign.status === "approved" ? "approved" : campaign.status, campaign.status, body.note || null);
      return route.fulfill({json: {ok: true}});
    }
    if (parts[1] === "pledges") {
      if (!user) return route.fulfill({status: 401, json: {error: "로그인 후 모의 후원에 참여할 수 있습니다."}});
      if (request.method() === "PATCH") {
        const pledge = state.pledges.find(p => p.id === body.pledgeId && p.backerId === user.id);
        if (!pledge) return route.fulfill({status: 403, json: {error: "권한이 없습니다."}});
        Object.assign(pledge, {status: "cancelled", cancelledAt: new Date().toISOString()});
        return route.fulfill({json: {ok: true}});
      }
      const validated = validatePledgeInput(body);
      if (validated.error) return route.fulfill({status: 400, json: {error: validated.error}});
      if (isCreator || campaign.status !== "published") return route.fulfill({status: 403, json: {error: "모집 중인 펀딩이 아니거나, 자신의 펀딩에는 후원할 수 없습니다."}});
      const input = validated.data!;
      state.pledges.push({id: id(), campaignId: campaign.id, backerId: user.id, rewardId: input.rewardId, amount: input.amount,
        paymentMethod: input.paymentMethod, status: "reserved", createdAt: new Date().toISOString(), cancelledAt: null, mpUsed: input.useMp});
      return route.fulfill({status: 201, json: {status: "reserved"}});
    }
    if (request.method() === "PATCH") {
      if (!isCreator) return route.fulfill({status: 403, json: {error: "권한이 없습니다."}});
      if (body.revision !== campaign.revision) return route.fulfill({status: 409, json: {error: "다른 곳에서 먼저 변경했습니다."}});
      if (body.action === "resubmit") {
        const validated = validateFundingApplication(body.input);
        if (validated.error) return route.fulfill({status: 400, json: {error: validated.error}});
        Object.assign(campaign, {status: "submitted", schedule: validated.data!.schedule, revision: campaign.revision + 1});
        event(campaign.id, "creator", "resubmitted", "submitted");
      } else if (body.action === "publish" && campaign.status === "approved") {
        Object.assign(campaign, {status: "published", publishedAt: new Date().toISOString(), endsAt: new Date(Date.now() + campaign.durationDays * 86_400_000).toISOString(), revision: campaign.revision + 1});
        event(campaign.id, "creator", "published", "published");
      } else return route.fulfill({status: 400, json: {error: "승인된 펀딩만 발행할 수 있습니다."}});
      return route.fulfill({json: {ok: true}});
    }
    return route.fulfill({json: {campaign: totals(campaign), viewer: {signedIn: !!user, isCreator, isOperator, emailConfirmed: true},
      history: isCreator || isOperator ? state.events.filter(e => e.campaignId === campaign.id) : null,
      myPledges: user ? state.pledges.filter(p => p.campaignId === campaign.id && p.backerId === user.id) : []}});
  });
  return state;
}

test.describe("FUNDING 신청·심사·발행·모의 후원 (API fixture)", () => {
  test.skip(process.env.PROOF_TEST_DEMO === "1", "공개 DB 화면 전용입니다.");

  test("검증 배지 없이 신청하고, 운영자 보완 요청·승인 후 발행해 모의 후원을 받는다", async ({page}) => {
    const backend = await installBackendFixture(page);
    backend.ideas.push(idea);
    const session = {user: fixtureUser as AuthUser | null};
    await page.route("**/api/auth/session", route => route.fulfill({json: {configured: true, user: session.user}}));
    await page.route("**/api/ideas/*/reviews", route => route.fulfill({json: {reviews: [], validation: null, validationStatus: "unavailable"}}));
    const funding = await installFundingFixture(page, session);

    await page.goto("/ideas/" + idea.id);
    await expect(page.getByText("Community Validated", {exact: true})).toHaveCount(0);
    await page.getByRole("link", {name: /리워드 펀딩 신청/}).click();
    await expect(page).toHaveURL(/\/funding\/apply\?idea=db-/);
    await expect(page.getByText(/배지·최소 평가 인원은 신청 조건이 아닙니다/)).toBeVisible();
    await expect(page.getByLabel("펀딩할 아이디어")).toHaveValue(idea.id);
    await page.getByLabel("펀딩 제목").fill("공개 아이디어의 첫 모의 펀딩");
    await page.getByLabel("한 줄 소개").fill("운영자 심사를 거쳐 발행되는 리워드 펀딩입니다.");
    await page.getByLabel(/실행·제작 계획/).fill("설계와 시제품 제작, 소량 생산, 리워드 포장까지 단계별로 진행합니다. ".repeat(3));
    await page.getByRole("textbox", {name: "제작·리워드 제공 일정", exact: true}).fill("1개월 설계, 2개월 시제품, 3개월 리워드 제공");
    await page.getByLabel("자료 링크 1").fill("https://example.com/mockup.png");
    await page.getByLabel(/리워드 제공 예정일/).fill(earliestDeliveryDate(30));
    await page.getByLabel("이름").fill("얼리버드 세트");
    await page.getByLabel("구성 설명").fill("첫 제작분을 받아보는 모의 리워드입니다.");
    await page.getByLabel("모의 금액 (원)").fill("30000");
    await expect(page.locator("input[autocomplete^='cc-'], input[name*='card' i]")).toHaveCount(0);
    await page.getByRole("button", {name: "운영자 심사 신청"}).click();
    await expect(page.getByText("심사 대기", {exact: true}).first()).toBeVisible();
    const campaignId = funding.campaigns[0].id;
    await expect(page).toHaveURL(new RegExp("/funding/" + campaignId + "$"));

    session.user = null;
    await page.goto("/funding");
    await expect(page.getByText("공개된 펀딩이 아직 없습니다", {exact: true})).toBeVisible();

    session.user = backer;
    await page.goto("/admin/funding");
    await expect(page.getByText("운영자 권한이 필요합니다", {exact: true})).toBeVisible();

    session.user = operator;
    await page.goto("/admin/funding");
    await page.getByRole("link", {name: /심사하기/}).click();
    await page.getByRole("radio", {name: "보완 요청"}).check();
    await page.getByLabel(/심사 의견/).fill("리워드 제공 일정의 근거를 보완해주세요.");
    await page.getByRole("button", {name: "심사 결과 저장"}).click();
    await expect(page.getByText("운영자 보완 요청", {exact: true})).toBeVisible();

    session.user = fixtureUser;
    await page.goto("/funding/" + campaignId);
    await expect(page.getByText("리워드 제공 일정의 근거를 보완해주세요.").first()).toBeVisible();
    await page.getByRole("link", {name: "신청서 수정·재제출"}).click();
    await page.getByRole("textbox", {name: "제작·리워드 제공 일정", exact: true}).fill("1개월 설계, 2개월 시제품, 3개월 소량 생산과 리워드 제공");
    await page.getByRole("button", {name: "보완 내용 제출"}).click();
    await expect(page.getByText("보완 후 재신청", {exact: true})).toBeVisible();

    session.user = operator;
    await page.goto("/funding/" + campaignId);
    await page.getByRole("button", {name: "심사 결과 저장"}).click();
    await expect(page.getByText("운영자 승인", {exact: true})).toBeVisible();

    session.user = fixtureUser;
    await page.goto("/funding/" + campaignId);
    page.once("dialog", dialog => void dialog.accept());
    await page.getByRole("button", {name: "펀딩 발행하기"}).click();
    await expect(page.getByText("자신의 펀딩에는 후원할 수 없습니다.")).toBeVisible();

    session.user = backer;
    await page.goto("/funding");
    await page.getByRole("link", {name: "공개 아이디어의 첫 모의 펀딩"}).first().click();
    await page.getByRole("button", {name: /얼리버드 세트/}).click();
    const dialog = page.getByRole("dialog", {name: "모의 후원 주문서"});
    await expect(dialog.getByText("시연용 · 실제 결제 없음").first()).toBeVisible();
    await dialog.getByRole("radio", {name: "가상 계좌이체 (DEMO)"}).check();
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", {name: "모의 후원 예약하기"}).click();
    await expect(page.locator(".funding-meter strong")).toHaveText("30,000원");
    await expect(page.getByText(/30,000원 · 가상 계좌이체 \(DEMO\) · 예약됨/)).toBeVisible();
    expect(funding.pledges[0]).toMatchObject({amount: 30000, paymentMethod: "mock_bank", status: "reserved"});

    page.once("dialog", confirm => void confirm.accept());
    await page.getByRole("button", {name: "예약 취소"}).click();
    await expect(page.locator(".funding-meter strong")).toHaveText("0원");
    await page.goto("/dashboard");
    await page.getByRole("tab", {name: "펀딩 · 모의 후원"}).click();
    await expect(page.getByText("취소됨", {exact: true})).toBeVisible();
  });

  test("신청 검증은 배지·결제정보 없이 계획·자료·일정만 요구한다", () => {
    const now = Date.parse("2026-12-07T03:00:00Z");
    const valid = {idea_id: ideaUuid, title: "모의 펀딩 검증", summary: "운영자 심사를 거치는 모의 펀딩", plan: "가".repeat(100),
      schedule: "설계 한 달, 시제품 두 달, 제공 세 달 예정", material_urls: ["https://example.com/a.png"], has_working_prototype: false,
      prototype_evidence_url: null, goal_amount: 1_000_000, duration_days: 30, reward_delivery_date: "2027-01-13",
      rewards: [{title: "기본", description: "기본 구성 리워드입니다.", price: 10_000, quantity_limit: null}]};
    expect(validateFundingApplication(valid, now).data).toBeTruthy();
    expect(validateFundingApplication({...valid, reward_delivery_date: "2027-01-12"}, now).error).toMatch(/7일/);
    expect(validateFundingApplication({...valid, has_working_prototype: true}, now).error).toMatch(/증빙/);
    expect(validateFundingApplication({...valid, validated_badge: true}, now).error).toMatch(/서버 관리/);
    expect(validatePledgeInput({amount: 10_000, paymentMethod: "mock_card", requestId: ideaUuid, cardNumber: "4111111111111111"}).error).toMatch(/결제 정보/);
  });
});
