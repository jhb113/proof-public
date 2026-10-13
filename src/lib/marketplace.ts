import type { Idea } from "@/lib/mock";

export const BUYER_ID = "buyer-demo";
export const SELLER_ID = "seller-demo";
export type SaleType = "BEST_OFFER" | "BUY_NOW" | "TIMED";
export type ListingStatus = "ACTIVE" | "OFFER_ACCEPTED" | "TRANSFER_PENDING" | "SOLD";
export type TransactionStatus = "OFFER_ACCEPTED" | "CONTRACT_PREPARATION" | "PAYMENT_PENDING" | "TRANSFER_IN_PROGRESS" | "BUYER_CONFIRMATION" | "COMPLETED";
export const saleLabels: Record<SaleType, string> = { BEST_OFFER: "Best Offer", BUY_NOW: "Buy Now", TIMED: "Timed Competitive Sale" };
export const transactionSteps: {status: TransactionStatus; label: string}[] = [
  {status: "OFFER_ACCEPTED", label: "Offer Accepted"},
  {status: "CONTRACT_PREPARATION", label: "Contract Preparation"},
  {status: "PAYMENT_PENDING", label: "Payment Pending"},
  {status: "TRANSFER_IN_PROGRESS", label: "Transfer In Progress"},
  {status: "BUYER_CONFIRMATION", label: "Buyer Confirmation"},
  {status: "COMPLETED", label: "Completed"},
];
export type MarketplaceListing = {
  id: string; projectId: string; sellerId: string; saleType: SaleType;
  askingPrice: number; reservePrice: number; status: ListingStatus;
  offerDeadline: string; periodClosed: boolean; createdAt: string;
  stage: string; problem: string; solution: string; targetUser: string;
  businessModel: string; progress: string; firstRegisteredAt: string;
  versions: {date: string; label: string}[];
};
export type TransferAsset = { id: string; listingId: string; name: string; description: string; included: boolean; confidential: boolean };
export type Offer = {
  id: string; listingId: string; buyerId: string; buyerName: string; organization: string;
  offerPrice: number; purchasePurpose: string; intendedUse: string; requestedAssets: string[];
  conditions: string; message: string; status: "PENDING" | "ACCEPTED" | "REJECTED";
  kind: "OFFER" | "BUY_NOW"; createdAt: string;
};
export type OfferInput = Omit<Offer, "id" | "buyerId" | "status" | "createdAt">;
export type DataRoomRequest = { id: string; listingId: string; buyerId: string; buyerName: string; status: "PENDING" | "APPROVED" | "REJECTED"; createdAt: string };
export type TransferChecklist = {id: string; transactionId: string; assetId: string; assetName: string; confirmed: boolean};
export type Transaction = {id: string; listingId: string; sellerId: string; buyerId: string; acceptedOfferId: string; status: TransactionStatus; createdAt: string};
export type MarketplaceState = {listings: MarketplaceListing[]; assets: TransferAsset[]; offers: Offer[]; requests: DataRoomRequest[]; transactions: Transaction[]; checklist: TransferChecklist[]; builds: string[]};
export type ListingInput = {projectId: string; saleType: SaleType; askingPrice: number; reservePrice: number; offerDeadline: string; stage: string; included: string[]; excluded: string[]};
export type MarketAction =
  | {type: "CREATE_LISTING"; input: ListingInput}
  | {type: "SUBMIT_OFFER"; input: OfferInput}
  | {type: "REQUEST_ACCESS"; listingId: string; buyerName: string}
  | {type: "DECIDE_ACCESS"; requestId: string; approved: boolean}
  | {type: "ACCEPT_OFFER"; offerId: string}
  | {type: "REJECT_OFFER"; offerId: string}
  | {type: "CLOSE_PERIOD"; listingId: string}
  | {type: "ADVANCE_TRANSACTION"; transactionId: string}
  | {type: "CHECK_ASSET"; checklistId: string; confirmed: boolean}
  | {type: "CONFIRM_TRANSFER"; transactionId: string}
  | {type: "START_BUILD"; projectId: string};

export const marketplaceIdeas: Idea[] = [
  {id: "local-guide-kit", registeredAt: "2026-09-05", title: "동네의 이야기를 담는 Local Guide Kit", description: "로컬 가이드가 테마 산책과 예약 페이지를 직접 구성하는 서비스 패키지입니다.", category: "라이프스타일", creator: "Walk Studio", image: "/images/photo-1518005020951-eccb494ad742.jpg", evaluations: 176, purchase: 39, positive: 83, likes: 142, comments: 28, deepReviews: 16, score: 70.5, eligible: true},
  {id: "pocket-chef", title: "냉장고 재료로 시작하는 PocketChef", description: "남은 재료를 입력하면 오늘 만들 수 있는 요리와 장보기 목록을 제안하는 식생활 서비스입니다.", category: "푸드", creator: "Pocket Studio", image: "/images/photo-1547592180-85f173990554.jpg", evaluations: 384, purchase: 64, positive: 89, likes: 256, comments: 61, deepReviews: 22, score: 82.3, eligible: true},
  {id: "field-notes", title: "고객 인터뷰를 실행으로 바꾸는 Field Notes", description: "소규모 팀이 인터뷰 기록에서 고객의 문제와 다음 실험을 정리하는 리서치 워크스페이스입니다.", category: "생산성", creator: "Field Collective", image: "/images/photo-1497215728101-856f4ea42174.jpg", evaluations: 218, purchase: 47, positive: 86, likes: 174, comments: 42, deepReviews: 19, score: 74.6, eligible: true},
];
const seedListings: MarketplaceListing[] = [
  {id: "focus-timer", projectId: "focus-timer", sellerId: SELLER_ID, saleType: "BEST_OFFER", askingPrice: 8000000, reservePrice: 0, status: "ACTIVE", offerDeadline: "", periodClosed: false, createdAt: "2026-10-01", stage: "작동 시제품", problem: "집중 도구 자체가 스마트폰 알림에 노출됩니다.", solution: "다이얼 하나로 몰입을 시작하는 독립형 데스크 타이머입니다.", targetUser: "재택근무자, 수험생, 소규모 업무 팀", businessModel: "제품 직접 판매와 팀용 액세서리", progress: "시제품 제작 및 사용자 인터뷰 완료. 양산 이전 단계입니다.", firstRegisteredAt: "2026-08-12", versions: [{date: "2026-08-12", label: "v1 · 아이디어 최초 등록"}, {date: "2026-09-20", label: "v2 · 시제품 및 인터뷰 자료 추가"}]},
  {id: "pocket-chef", projectId: "pocket-chef", sellerId: SELLER_ID, saleType: "BUY_NOW", askingPrice: 12000000, reservePrice: 0, status: "ACTIVE", offerDeadline: "", periodClosed: false, createdAt: "2026-10-03", stage: "MVP", problem: "식재료가 남아도 무엇을 요리할지 결정하기 어렵습니다.", solution: "보유 재료를 바탕으로 요리와 장보기 목록을 연결합니다.", targetUser: "1–2인 가구와 식재료 낭비를 줄이고 싶은 사용자", businessModel: "기본 무료, 식단 관리 구독 모델 검토", progress: "클릭 가능한 MVP와 초기 인터뷰 자료를 준비했습니다.", firstRegisteredAt: "2026-08-18", versions: [{date: "2026-08-18", label: "v1 · 아이디어 최초 등록"}, {date: "2026-09-28", label: "v2 · MVP 패키지 업데이트"}]},
  {id: "field-notes", projectId: "field-notes", sellerId: SELLER_ID, saleType: "TIMED", askingPrice: 0, reservePrice: 5000000, status: "ACTIVE", offerDeadline: "2026-10-26", periodClosed: false, createdAt: "2026-10-12", stage: "Prototype", problem: "인터뷰 기록이 실행할 제품 가설로 이어지지 못합니다.", solution: "관찰, 문제, 실험을 연결하는 리서치 보드입니다.", targetUser: "초기 스타트업, 제품 디자이너, 리서처", businessModel: "팀 단위 구독 모델을 검토 중입니다.", progress: "화면 설계와 프로토타입, 인터뷰 템플릿 준비 완료.", firstRegisteredAt: "2026-09-02", versions: [{date: "2026-09-02", label: "v1 · 아이디어 최초 등록"}, {date: "2026-10-05", label: "v2 · 팀 사용성 검증 자료 추가"}]},
];
const assetNames = ["Business Plan", "Market Research", "Figma Prototype", "Source Code", "Brand Assets", "Domain"];
export const emptyMarketplace = (): MarketplaceState => ({listings: seedListings.map(l => ({...l})), assets: seedListings.flatMap(l => [
  ...assetNames.map((name, index) => ({id: `${l.id}-asset-${index}`, listingId: l.id, name, description: `${name}의 이전 범위와 전달 일정은 계약 준비 단계에서 확인합니다.`, included: true, confidential: [0, 1, 2, 3].includes(index)})),
  ...["Patent / Patent Application", "Existing Company", "Seller Personal Accounts"].map((name, index) => ({id: `${l.id}-excluded-${index}`, listingId: l.id, name, description: "이번 독점 양도에 포함되지 않습니다.", included: false, confidential: false})),
]), offers: seedListings.flatMap(l => [
  {id: `${l.id}-offer-1`, listingId: l.id, buyerId: "buyer-abc", buyerName: "이서준", organization: "ABC Labs", offerPrice: l.saleType === "BUY_NOW" ? l.askingPrice : l.saleType === "TIMED" ? 6200000 : 7500000, purchasePurpose: "Direct commercialization", intendedUse: "기존 제품팀과 통합해 6개월 내 출시를 준비합니다.", requestedAssets: assetNames, conditions: "1개월 인수인계 지원 희망", message: "프로토타입과 시장 조사 자료를 확인하고 실행 계획을 협의하고 싶습니다.", status: "PENDING" as const, kind: l.saleType === "BUY_NOW" ? "BUY_NOW" as const : "OFFER" as const, createdAt: "2026-10-10"},
  {id: `${l.id}-offer-2`, listingId: l.id, buyerId: "buyer-next", buyerName: "박유진", organization: "Next Product", offerPrice: l.saleType === "BUY_NOW" ? l.askingPrice : l.saleType === "TIMED" ? 7100000 : 8500000, purchasePurpose: "신규 서비스 개발", intendedUse: "소규모 테스트를 거쳐 사용자 피드백을 반영하겠습니다.", requestedAssets: assetNames.slice(0, 4), conditions: "기술 문서와 코드 검토 후 범위 협의", message: "준비된 실행 팀이 있으며 구체적인 이전 일정을 논의하고 싶습니다.", status: "PENDING" as const, kind: l.saleType === "BUY_NOW" ? "BUY_NOW" as const : "OFFER" as const, createdAt: "2026-10-11"},
]), requests: [], transactions: [], checklist: [], builds: []});

export function restoreMarketplace(saved: unknown): MarketplaceState {
  const fallback = emptyMarketplace();
  if (!saved || typeof saved !== "object") return fallback;
  const candidate = saved as Partial<MarketplaceState>;
  return Object.fromEntries(Object.entries(fallback).map(([key, value]) => [key, Array.isArray(candidate[key as keyof MarketplaceState]) ? candidate[key as keyof MarketplaceState] : value])) as MarketplaceState;
}

export function reduceMarketplace(state: MarketplaceState, action: MarketAction, context: {ideas: Idea[]; activeFundingIds: string[]; role: "buyer" | "seller"; buyerId?: string; sellerId?: string}): MarketplaceState {
  const buyerId = context.buyerId ?? BUYER_ID;
  const sellerId = context.sellerId ?? SELLER_ID;
  const now = new Date().toISOString();
  const id = () => crypto.randomUUID();
  const fail = (message: string): never => {throw new Error(message);};
  const listingFor = (listingId: string) => state.listings.find(l => l.id === listingId) ?? fail("판매 프로젝트를 찾을 수 없습니다.");
  const requireSeller = () => {if (context.role !== "seller") fail("판매자 데모로 전환해주세요.");};
  const requireBuyer = () => {if (context.role !== "buyer") fail("구매자 데모로 전환해주세요.");};
  const requireOwner = (listing: MarketplaceListing) => { requireSeller(); if (listing.sellerId !== sellerId) fail("이 프로젝트의 판매자만 변경할 수 있습니다."); };
  const requireActive = (listing: MarketplaceListing) => {
    if (listing.status !== "ACTIVE") fail("이미 양도가 진행 중이거나 완료된 프로젝트입니다.");
  };
  if (action.type === "START_BUILD") {
    if (!context.ideas.find(i => i.id === action.projectId)?.eligible) fail("커뮤니티 검증이 필요합니다.");
    if (state.listings.some(l => l.projectId === action.projectId && l.status !== "ACTIVE")) fail("양도 중이거나 SOLD 상태인 프로젝트는 제작 계획을 변경할 수 없습니다.");
    return {...state, builds: [...new Set([...state.builds, action.projectId])]};
  }
  if (action.type === "CREATE_LISTING") {
    requireSeller(); const input = action.input;
    const idea = context.ideas.find(i => i.id === input.projectId);
    if (!idea?.eligible) fail("검증된 아이디어만 판매할 수 있습니다.");
    if (context.activeFundingIds.includes(input.projectId)) fail("현재 펀딩이 진행 중인 프로젝트는 일반 프로젝트 판매를 시작할 수 없습니다.");
    if (state.listings.some(l => l.projectId === input.projectId)) fail("이미 등록되었거나 독점 양도가 완료된 프로젝트입니다.");
    if (!["BEST_OFFER", "BUY_NOW", "TIMED"].includes(input.saleType)) fail("판매 방식을 확인해주세요.");
    if (!input.included.length || !input.excluded.length || input.included.some(a => !a.trim() || input.excluded.includes(a)) || input.excluded.some(a => !a.trim()) || !input.stage.trim()) fail("포함·제외 항목과 프로젝트 단계를 입력해주세요.");
    const price = input.saleType === "TIMED" ? input.reservePrice : input.askingPrice;
    if (!Number.isSafeInteger(price) || price < 1) fail("가격은 1원 이상의 정수로 입력해주세요.");
    if (input.saleType === "TIMED" && (!/^\d{4}-\d{2}-\d{2}$/.test(input.offerDeadline) || input.offerDeadline < now.slice(0,10))) fail("Offer 종료일을 오늘 이후로 설정해주세요.");
    const listingId = id();
    const listing: MarketplaceListing = {id: listingId, projectId: input.projectId, sellerId, saleType: input.saleType, askingPrice: input.saleType === "TIMED" ? 0 : price, reservePrice: input.saleType === "TIMED" ? price : 0, status: "ACTIVE", offerDeadline: input.offerDeadline, periodClosed: false, createdAt: now, stage: input.stage, problem: idea!.description, solution: idea!.title, targetUser: "창작자가 타깃 사용자를 준비하고 있습니다.", businessModel: "수익 모델 상세 정보는 판매자와 협의합니다.", progress: "Community Validation 완료 · 양도 패키지 준비", firstRegisteredAt: idea!.registeredAt ?? now.slice(0,10), versions: [{date: now.slice(0,10), label: "v1 · Proof registration record / 판매 패키지 등록"}]};
    const assets = [...input.included.map(name => ({name, included: true})), ...input.excluded.map(name => ({name, included: false}))].map(a => ({...a, id: id(), listingId, description: a.included ? "이전 범위는 판매자와 확인합니다." : "양도에 포함되지 않습니다.", confidential: a.included}));
    return {...state, listings: [...state.listings, listing], assets: [...state.assets, ...assets]};
  }
  if (action.type === "SUBMIT_OFFER") {
    requireBuyer(); const input = action.input; const listing = listingFor(input.listingId); requireActive(listing);
    if (context.activeFundingIds.includes(listing.projectId)) fail("진행 중인 펀딩이 있는 프로젝트에는 Offer를 제출할 수 없습니다.");
    if (listing.saleType === "TIMED" && listing.periodClosed) fail("Offer 접수가 종료되었습니다.");
    if (state.offers.some(o => o.listingId === listing.id && o.buyerId === buyerId && o.status === "PENDING")) fail("이미 대기 중인 제안이 있습니다.");
    if (!Number.isSafeInteger(input.offerPrice) || input.offerPrice < 1) fail("Offer Price를 확인해주세요.");
    if (listing.saleType === "BUY_NOW" && input.kind !== "BUY_NOW") fail("Buy Now 판매는 고정 가격의 구매 의사로 접수해주세요.");
    if (input.kind === "BUY_NOW" && (listing.saleType !== "BUY_NOW" || input.offerPrice !== listing.askingPrice)) fail("고정 가격을 확인해주세요.");
    if (listing.saleType === "TIMED" && input.offerPrice < listing.reservePrice) fail("Reserve Price 이상의 금액을 입력해주세요.");
    if (!input.buyerName.trim() || !input.organization.trim() || !input.purchasePurpose.trim() || !input.intendedUse.trim() || input.message.trim().length < 10 || !input.requestedAssets.length) fail("구매자 정보, 목적, 이전 항목과 메시지를 확인해주세요.");
    const includedNames = state.assets.filter(a => a.listingId === listing.id && a.included).map(a => a.name);
    if (input.requestedAssets.some(name => !includedNames.includes(name))) fail("포함된 자산 중에서 요청 항목을 선택해주세요.");
    return {...state, offers: [...state.offers, {...input, buyerName: input.buyerName.trim(), organization: input.organization.trim(), id: id(), buyerId, status: "PENDING", createdAt: now}]};
  }
  if (action.type === "REQUEST_ACCESS") {
    requireBuyer(); const listing = listingFor(action.listingId); requireActive(listing);
    if (state.requests.some(r => r.listingId === listing.id && r.buyerId === buyerId && r.status !== "REJECTED")) fail("이미 접근 요청이 등록되어 있습니다.");
    return {...state, requests: [...state.requests, {id: id(), listingId: listing.id, buyerId, buyerName: action.buyerName.trim() || "데모 구매자", status: "PENDING", createdAt: now}]};
  }
  if (action.type === "DECIDE_ACCESS") {
    requireSeller(); const request = state.requests.find(r => r.id === action.requestId);
    if (!request || request.status !== "PENDING" || listingFor(request.listingId).status !== "ACTIVE") fail("처리 가능한 접근 요청이 아닙니다.");
    requireOwner(listingFor(request!.listingId));
    return {...state, requests: state.requests.map(r => r.id === action.requestId ? {...r, status: action.approved ? "APPROVED" : "REJECTED"} : r)};
  }
  if (action.type === "CLOSE_PERIOD") {
    requireSeller(); const listing = listingFor(action.listingId); requireOwner(listing); requireActive(listing);
    if (listing.saleType !== "TIMED") fail("기간형 판매만 종료할 수 있습니다.");
    return {...state, listings: state.listings.map(l => l.id === listing.id ? {...l, periodClosed: true} : l)};
  }
  if (action.type === "ACCEPT_OFFER" || action.type === "REJECT_OFFER") {
    requireSeller(); const offer = state.offers.find(o => o.id === action.offerId);
    if (!offer || offer.status !== "PENDING") fail("처리 가능한 Offer가 아닙니다.");
    const listing = listingFor(offer!.listingId); requireOwner(listing); requireActive(listing);
    if (action.type === "REJECT_OFFER") return {...state, offers: state.offers.map(o => o.id === action.offerId ? {...o, status: "REJECTED"} : o)};
    if (context.activeFundingIds.includes(listing.projectId)) fail("진행 중인 펀딩이 있는 프로젝트의 Offer는 수락할 수 없습니다.");
    if (listing.saleType === "TIMED" && !listing.periodClosed) fail("Offer 기간을 종료한 후 선택해주세요.");
    const transactionId = id();
    return {...state, listings: state.listings.map(l => l.id === listing.id ? {...l, status: "OFFER_ACCEPTED"} : l), offers: state.offers.map(o => o.listingId === listing.id ? {...o, status: o.id === action.offerId ? "ACCEPTED" : "REJECTED"} : o), transactions: [...state.transactions, {id: transactionId, listingId: listing.id, sellerId: listing.sellerId, buyerId: offer!.buyerId, acceptedOfferId: offer!.id, status: "OFFER_ACCEPTED", createdAt: now}], checklist: [...state.checklist, ...state.assets.filter(a => a.listingId === listing.id && a.included).map(a => ({id: id(), transactionId, assetId: a.id, assetName: a.name, confirmed: false}))]};
  }
  if (action.type === "CHECK_ASSET") {
    requireBuyer(); const item = state.checklist.find(c => c.id === action.checklistId);
    const tx = state.transactions.find(t => t.id === item?.transactionId);
    if (!tx || tx.buyerId !== buyerId || !["TRANSFER_IN_PROGRESS", "BUYER_CONFIRMATION"].includes(tx.status)) fail("이전 확인 단계에서 구매자만 확인할 수 있습니다.");
    return {...state, checklist: state.checklist.map(c => c.id === action.checklistId ? {...c, confirmed: action.confirmed} : c)};
  }
  const transaction = state.transactions.find(t => t.id === action.transactionId);
  if (!transaction) fail("거래를 찾을 수 없습니다.");
  if (action.type === "CONFIRM_TRANSFER") {
    requireBuyer();
    if (transaction!.buyerId !== buyerId || transaction!.status !== "BUYER_CONFIRMATION") fail("구매자 확인 단계가 아닙니다.");
    const checklist = state.checklist.filter(c => c.transactionId === transaction!.id);
    if (!checklist.length || !checklist.every(c => c.confirmed)) fail("모든 이전 항목을 확인해주세요.");
    return {...state, transactions: state.transactions.map(t => t.id === transaction!.id ? {...t, status: "COMPLETED"} : t), listings: state.listings.map(l => l.id === transaction!.listingId ? {...l, status: "SOLD"} : l)};
  }
  requireOwner(listingFor(transaction!.listingId));
  // PAYMENT_PENDING advances only as an explicit demo action; production
  // must verify payment via MarketplacePaymentProvider before asset transfer.
  const index = transactionSteps.findIndex(s => s.status === transaction!.status);
  if (index < 0 || index >= 4) fail("다음 단계는 구매자의 확인이 필요합니다.");
  return {...state, transactions: state.transactions.map(t => t.id === transaction!.id ? {...t, status: transactionSteps[index + 1].status} : t), listings: state.listings.map(l => l.id === transaction!.listingId ? {...l, status: "TRANSFER_PENDING"} : l)};
}
