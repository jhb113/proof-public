import { areas, rewardRules, terms } from "@/lib/terms";

const { reviewers, purchaseIntent } = rewardRules.validation;

/** The four stages an idea moves through. Home and the guide page both read this. */
export const journeySteps = [
  {
    key: "idea",
    title: "아이디어 올리기",
    summary: "해결하고 싶은 문제와 방법을 적어 공개해요.",
    detail: "초안으로 저장했다가 준비되면 공개할 수 있어요. 작동하는 시제품은 필요 없어요.",
    links: [{ href: "/ideas/new", label: "아이디어 올리기" }],
  },
  {
    key: "review",
    title: "커뮤니티 평가",
    summary: "다른 사람들이 필요성·구매 의향·적정 가격을 평가해요.",
    detail: `평가자 ${reviewers}명 이상, 긍정 구매 의향 ${purchaseIntent}% 이상이면 ‘${terms.badge}’를 받아요.`,
    links: [{ href: areas.ideas.href, label: "평가할 아이디어 찾기" }],
  },
  {
    key: "funding",
    title: "리워드 펀딩",
    summary: "아이디어로 만들고 싶은 제품이나 서비스를 소개하고 모의 후원을 받아요.",
    detail: "운영자 심사 후 펀딩을 공개할 수 있어요. 목표 금액을 채우면 모의 후원이 확정돼요.",
    links: [{ href: areas.funding.href, label: "펀딩 둘러보기" }],
  },
  {
    key: "next",
    title: "거래·투자 연결",
    summary: "배지를 받은 아이디어는 양도하거나 투자자에게 소개할 수 있어요.",
    detail: "거래소와 투자 연결은 시연용 기능이에요. 실제 계약·결제·지분 이동은 없어요.",
    links: [
      { href: areas.marketplace.href, label: areas.marketplace.label },
      { href: areas.investors.href, label: areas.investors.label },
    ],
  },
] as const;
