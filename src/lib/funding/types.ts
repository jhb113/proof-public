// FUNDING application, operator review and Mock pledge contracts.
// All amounts are university-project Mock values. No card data is collected and no money moves.
// The community validation badge is not an application requirement (PROOF-POLICIES §1, §8.1).

export const fundingStatuses = ["submitted", "changes_requested", "rejected", "approved", "published", "withdrawn"] as const;
export type FundingStatus = (typeof fundingStatuses)[number];
export const fundingStatusLabels: Record<FundingStatus, string> = {
  submitted: "심사 대기",
  changes_requested: "보완 요청",
  rejected: "반려",
  approved: "승인 · 발행 대기",
  published: "모집 중",
  withdrawn: "신청 철회",
};
export const reviewDecisions = ["approve", "request_changes", "reject"] as const;
export type ReviewDecision = (typeof reviewDecisions)[number];
export const mockPaymentMethods = [
  {id: "mock_card", label: "가상 카드 (DEMO)"},
  {id: "mock_bank", label: "가상 계좌이체 (DEMO)"},
  {id: "mock_wallet", label: "가상 간편결제 (DEMO)"},
] as const;
export type MockPaymentMethod = (typeof mockPaymentMethods)[number]["id"];

export type FundingRewardInput = {title: string; description: string; price: number; quantity_limit: number | null};
export type FundingApplicationInput = {
  idea_id?: string;
  title: string;
  summary: string;
  plan: string;
  schedule: string;
  material_urls: string[];
  has_working_prototype: boolean;
  prototype_evidence_url: string | null;
  goal_amount: number;
  duration_days: number;
  reward_delivery_date: string;
  rewards: FundingRewardInput[];
};

export type FundingReward = {id: string; position: number; title: string; description: string; price: number; quantityLimit: number | null; reserved: number;
  /** MP-only units the creator set aside (mock exchange). */ mpPrice?: number | null; mpQuantity?: number | null; mpExchanged?: number};
export type FundingCampaign = {
  id: string;
  ideaId: string;
  creatorId: string;
  creator: string;
  status: FundingStatus;
  title: string;
  summary: string;
  plan: string;
  schedule: string;
  materialUrls: string[];
  hasWorkingPrototype: boolean;
  prototypeEvidenceUrl: string | null;
  goalAmount: number;
  durationDays: number;
  rewardDeliveryDate: string;
  revision: number;
  submittedAt: string;
  publishedAt: string | null;
  endsAt: string | null;
  updatedAt: string;
  raised: number;
  backers: number;
  rewards: FundingReward[];
  idea?: {title: string; image: string; category: string; validated?: boolean} | null;
};
export type FundingEvent = {id: number; actorRole: "creator" | "operator"; action: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string};
export type FundingPledge = {id: string; campaignId: string; campaignTitle?: string; rewardId: string | null; rewardTitle?: string | null; amount: number;
  paymentMethod: MockPaymentMethod; status: "reserved" | "cancelled"; createdAt: string; cancelledAt: string | null; mpUsed: number; mpRate?: number};
export type FundingViewer = {signedIn: boolean; isCreator: boolean; isOperator: boolean};

export const fundingEventLabels: Record<string, string> = {
  submitted: "신청 접수",
  resubmitted: "보완 후 재신청",
  approved: "운영자 승인",
  changes_requested: "운영자 보완 요청",
  rejected: "운영자 반려",
  published: "펀딩 발행",
  withdrawn: "신청 철회",
};

export const campaignUuid = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;

/** Display phase. Settlement of success/failure is a later phase and is never inferred as final here. */
export function fundingPhase(campaign: Pick<FundingCampaign, "status" | "endsAt" | "raised" | "goalAmount">, now = Date.now()) {
  if (campaign.status !== "published") return {key: campaign.status, label: fundingStatusLabels[campaign.status], open: false};
  if (campaign.endsAt && Date.parse(campaign.endsAt) <= now)
    return campaign.raised >= campaign.goalAmount
      ? {key: "succeeded", label: "펀딩 성공 · 모의 결제 확정", open: false}
      : {key: "failed", label: "목표 미달 · 모의 예약 전액 취소", open: false};
  return {key: "recruiting", label: "모집 중", open: true};
}

/** Base value of 1 MP; higher REP tiers get more (see tierBenefits). At most half of the pledge. Mirrors funding_pledge. */
export const MP_WON = 100;
export const maxMpFor = (amount: number, usable: number, rate = MP_WON) => Math.max(0, Math.min(usable, Math.floor(amount / 2 / rate)));

export function daysLeft(endsAt: string | null, now = Date.now()) {
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 86_400_000));
}

function httpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && value.length <= 500 && !/\s/.test(value);
  } catch { return false; }
}

function kstToday(now: number) {
  return new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
}
function addDays(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function earliestDeliveryDate(durationDays: number, now = Date.now()) {
  return addDays(kstToday(now), durationDays + 7);
}

const allowedKeys = ["idea_id", "title", "summary", "plan", "schedule", "material_urls", "has_working_prototype",
  "prototype_evidence_url", "goal_amount", "duration_days", "reward_delivery_date", "rewards"];

/** Mirrors the database checks in funding_submit so the form can explain errors. The database remains authoritative. */
export function validateFundingApplication(value: unknown, now = Date.now()): {data: FundingApplicationInput; error?: never} | {error: string; data?: never} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {error: "펀딩 신청 정보를 확인해주세요."};
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !allowedKeys.includes(key))) return {error: "상태나 심사 결과 등 서버 관리 항목은 신청서에서 변경할 수 없습니다."};
  const text = (key: string) => typeof input[key] === "string" ? (input[key] as string).trim() : "";
  const int = (key: string) => typeof input[key] === "number" && Number.isSafeInteger(input[key]) ? input[key] as number : NaN;
  const ideaId = input.idea_id === undefined ? undefined : campaignUuid(input.idea_id);
  if (input.idea_id !== undefined && !ideaId) return {error: "펀딩을 신청할 IDEA를 선택해주세요."};
  const title = text("title"), summary = text("summary"), plan = text("plan"), schedule = text("schedule");
  if (title.length < 5 || title.length > 80) return {error: "펀딩 제목은 5~80자로 입력해주세요."};
  if (summary.length < 10 || summary.length > 160) return {error: "한 줄 소개는 10~160자로 입력해주세요."};
  if (plan.length < 100 || plan.length > 8000) return {error: "실행·제작 계획은 100~8,000자로 구체적으로 작성해주세요."};
  if (schedule.length < 20 || schedule.length > 2000) return {error: "제작·리워드 제공 일정은 20~2,000자로 입력해주세요."};
  const materials = Array.isArray(input.material_urls) ? input.material_urls.map(url => typeof url === "string" ? url.trim() : "") : null;
  if (!materials || materials.length < 1 || materials.length > 5 || materials.some(url => !httpsUrl(url)) || new Set(materials).size !== materials.length)
    return {error: "목업·콘셉트 이미지·영상·도면 등 결과물을 이해할 수 있는 자료 링크를 HTTPS로 1~5개 입력해주세요."};
  if (typeof input.has_working_prototype !== "boolean") return {error: "작동하는 프로토타입 보유 여부를 선택해주세요."};
  const evidence = text("prototype_evidence_url") || null;
  if (evidence && !httpsUrl(evidence)) return {error: "프로토타입 증빙은 HTTPS 링크로 입력해주세요."};
  if (input.has_working_prototype && !evidence) return {error: "작동하는 프로토타입이 있다고 표시했다면 확인할 수 있는 증빙 링크를 입력해주세요."};
  const goal = int("goal_amount"), duration = int("duration_days");
  if (!(goal >= 100_000 && goal <= 100_000_000)) return {error: "모의 목표 금액은 100,000~100,000,000원 사이로 입력해주세요."};
  if (!(duration >= 7 && duration <= 60)) return {error: "모집 기간은 7~60일로 입력해주세요."};
  const delivery = text("reward_delivery_date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(delivery) || Number.isNaN(Date.parse(delivery + "T00:00:00Z"))) return {error: "리워드 제공 예정일을 선택해주세요."};
  if (delivery < earliestDeliveryDate(duration, now)) return {error: "리워드 제공 예정일은 모집 종료 후 최소 7일 이후로 정해주세요."};
  if (delivery > addDays(kstToday(now), 730)) return {error: "리워드 제공 예정일은 2년 이내로 정해주세요."};
  if (!Array.isArray(input.rewards) || input.rewards.length < 1 || input.rewards.length > 5) return {error: "리워드를 1~5개 입력해주세요."};
  const rewards: FundingRewardInput[] = [];
  for (const [index, raw] of input.rewards.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {error: `${index + 1}번째 리워드를 확인해주세요.`};
    const reward = raw as Record<string, unknown>;
    if (Object.keys(reward).some(key => !["title", "description", "price", "quantity_limit"].includes(key))) return {error: `${index + 1}번째 리워드 항목을 확인해주세요.`};
    const rewardTitle = typeof reward.title === "string" ? reward.title.trim() : "";
    const description = typeof reward.description === "string" ? reward.description.trim() : "";
    const price = typeof reward.price === "number" && Number.isSafeInteger(reward.price) ? reward.price : NaN;
    const limit = reward.quantity_limit === null || reward.quantity_limit === undefined ? null :
      typeof reward.quantity_limit === "number" && Number.isSafeInteger(reward.quantity_limit) ? reward.quantity_limit : NaN;
    if (rewardTitle.length < 2 || rewardTitle.length > 60) return {error: `${index + 1}번째 리워드 이름은 2~60자로 입력해주세요.`};
    if (description.length < 10 || description.length > 400) return {error: `${index + 1}번째 리워드 설명은 10~400자로 입력해주세요.`};
    if (!(price >= 1000 && price <= 5_000_000)) return {error: `${index + 1}번째 리워드 모의 금액은 1,000~5,000,000원으로 입력해주세요.`};
    if (limit !== null && !(limit >= 1 && limit <= 10_000)) return {error: `${index + 1}번째 리워드 수량 제한은 1~10,000개 또는 비워 두세요.`};
    rewards.push({title: rewardTitle, description, price, quantity_limit: limit});
  }
  return {data: {
    ...(ideaId ? {idea_id: ideaId} : {}),
    title, summary, plan, schedule, material_urls: materials,
    has_working_prototype: input.has_working_prototype, prototype_evidence_url: evidence,
    goal_amount: goal, duration_days: duration, reward_delivery_date: delivery, rewards,
  }};
}

export function validatePledgeInput(value: unknown): {data: {rewardId: string | null; amount: number; paymentMethod: MockPaymentMethod; requestId: string; useMp: number}; error?: never} | {error: string; data?: never} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {error: "모의 후원 정보를 확인해주세요."};
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !["rewardId", "amount", "paymentMethod", "requestId", "useMp"].includes(key))) return {error: "결제 정보는 입력받지 않습니다. 모의 후원 항목만 보내주세요."};
  const rewardId = input.rewardId === null || input.rewardId === undefined ? null : campaignUuid(input.rewardId);
  if (input.rewardId && !rewardId) return {error: "리워드를 다시 선택해주세요."};
  const amount = typeof input.amount === "number" && Number.isSafeInteger(input.amount) ? input.amount : NaN;
  if (!(amount >= 1000 && amount <= 10_000_000)) return {error: "모의 후원 금액은 1,000~10,000,000원으로 입력해주세요."};
  const paymentMethod = mockPaymentMethods.find(method => method.id === input.paymentMethod)?.id;
  if (!paymentMethod) return {error: "가상 결제수단을 선택해주세요."};
  const requestId = campaignUuid(input.requestId);
  if (!requestId) return {error: "요청 식별자를 확인해주세요."};
  const useMp = input.useMp === undefined ? 0 : typeof input.useMp === "number" && Number.isSafeInteger(input.useMp) ? input.useMp : NaN;
  if (!(useMp >= 0 && useMp * MP_WON <= amount / 2 * 1.5)) return {error: "MP 할인은 후원 금액의 절반까지 쓸 수 있습니다."};
  return {data: {rewardId, amount, paymentMethod, requestId, useMp}};
}
