/** Marketplace and Investor Connect on real accounts. Everything is mock: no contract, money or rights move. */

export type SaleType = "best_offer" | "buy_now" | "timed";
export type ListingStatus = "active" | "transfer_pending" | "sold" | "withdrawn";
export type DealStatus = "offer_accepted" | "contract_preparation" | "payment_pending" | "transfer_in_progress" | "buyer_confirmation" | "completed";

export const saleTypeLabels: Record<SaleType, string> = {best_offer: "가격 제안 받기", buy_now: "즉시 구매", timed: "기간 경쟁 제안"};
export const listingStatusLabels: Record<ListingStatus, string> = {active: "판매 중", transfer_pending: "양도 진행 중", sold: "양도 완료", withdrawn: "판매 철회"};
export const dealSteps: {status: DealStatus; label: string; party: "seller" | "buyer"}[] = [
  {status: "offer_accepted", label: "제안 수락", party: "seller"},
  {status: "contract_preparation", label: "모의 계약 준비", party: "seller"},
  {status: "payment_pending", label: "모의 대금 확인", party: "seller"},
  {status: "transfer_in_progress", label: "자산 이전 중", party: "seller"},
  {status: "buyer_confirmation", label: "구매자 인수 확인", party: "buyer"},
  {status: "completed", label: "양도 완료", party: "buyer"},
];
export const investmentStages = ["Pre-Seed", "Seed", "Series A"] as const;

export type IdeaSummary = {id: string; title: string; image: string; category: string; creator: string; summary: string;
  reviewers: number; purchasePercent: number | null; version: number};

export type Listing = {
  id: string; ideaId: string; sellerId: string; saleType: SaleType; askingPrice: number | null; reservePrice: number | null;
  offerDeadline: string | null; stage: string; businessModel: string; progress: string; includedAssets: string[]; excludedAssets: string[];
  status: ListingStatus; createdAt: string; offers: number; topOffer: number | null; idea: IdeaSummary | null;
};
export type Offer = {id: string; listingId: string; buyerId: string; buyerName: string; kind: "offer" | "buy_now"; price: number; organization: string;
  purpose: string; intendedUse: string; requestedAssets: string[]; conditions: string; message: string;
  status: "pending" | "accepted" | "rejected" | "withdrawn"; createdAt: string};
export type AccessRequest = {id: string; buyerId: string; buyerName: string; status: "pending" | "approved" | "rejected"; createdAt: string};
export type Deal = {id: string; sellerId: string; buyerId: string; price: number; status: DealStatus; updatedAt: string};

export type InvestorProject = {
  id: string; ideaId: string; ownerId: string; investmentStage: (typeof investmentStages)[number]; desiredAmount: number; teamSize: number;
  market: string; businessModel: string; progress: string; team: string; useOfFunds: string; status: "open" | "closed";
  createdAt: string; interests: number; idea: IdeaSummary | null;
};
export type Interest = {id: string; investorId: string; investorName: string; organization: string; amount: number | null; message: string;
  status: "sent" | "meeting_requested" | "declined"; reply: string | null; createdAt: string};

export const won = (value: number | null | undefined) => value === null || value === undefined ? "—" : new Intl.NumberFormat("ko-KR").format(value) + "원";
export const uuidOf = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;
