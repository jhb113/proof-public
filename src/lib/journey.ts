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
    summary: "검증 결과를 공개한 채로 첫 생산 펀딩을 열어요.",
    detail: "운영자 심사를 거쳐 공개되고, 목표 금액에 도달해야 성사돼요(모의 결제).",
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

/** Two ways in: people with ideas, and people who review them. */
export const rolePaths = [
  {
    key: "creator",
    title: "아이디어가 있어요",
    steps: ["아이디어를 올려 공개해요", "평가로 수요를 확인해요", "검증되면 펀딩·거래·투자로 이어가요"],
    cta: { href: "/ideas/new", label: "아이디어 올리기" },
  },
  {
    key: "reviewer",
    title: "평가하고 보상받을래요",
    steps: [
      `평가하면 ${terms.rep} +${rewardRules.firstReview.rep}·${terms.mp} +${rewardRules.firstReview.mp}P`,
      `좋은 평가(AI 품질 ${rewardRules.aiQuality.threshold}점 이상)는 추가 +${rewardRules.aiQuality.mp}P`,
      "모은 포인트로 상품 교환이나 후원 할인",
    ],
    cta: { href: areas.ideas.href, label: "평가할 아이디어 찾기" },
  },
] as const;
