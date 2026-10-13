export type Idea = {
  id: string;
  registeredAt?: string;
  title: string;
  description: string;
  category: string;
  creator: string;
  image: string;
  evaluations: number;
  purchase: number;
  positive: number;
  likes: number;
  comments: number;
  deepReviews?: number;
  score: number;
  eligible: boolean;
};

export type Funding = {
  id: string;
  title: string;
  description: string;
  category: string;
  creator: string;
  image: string;
  raised: number;
  goal: number;
  backers: number;
  days: number;
  validated: boolean;
  ideaId?: string;
  rewards: {
    id: string;
    title: string;
    price: number;
    description: string;
  }[];
};

export type Evaluator = {
  id: string;
  name: string;
  role: string;
  reputation: number;
  tier: string;
  reviews: number;
  helpful: number;
  fields: string[];
  bio: string;
};

export const ideas: Idea[] = [
  {
    id: "focus-timer",
    title: "손끝으로 몰입을 시작하는 포커스 타이머",
    description:
      "스마트폰을 뒤집어 두고 다이얼을 돌리면 집중 시간이 시작되는 작은 데스크 타이머입니다. 앱 없이도 몰입 기록을 확인할 수 있어요.",
    category: "생산성",
    creator: "민준호",
    image: "/images/photo-1497215728101-856f4ea42174.jpg",
    evaluations: 286,
    purchase: 82,
    positive: 91,
    likes: 428,
    comments: 74,
    deepReviews: 18,
    score: 90,
    eligible: true,
  },
  {
    id: "orbit-desk",
    title: "책상 위 공간을 넓히는 모듈형 데스크 독",
    description:
      "노트북과 스마트폰을 세워 두고 흩어진 케이블까지 한곳에 정리할 수 있는 확장형 알루미늄 데스크 독입니다.",
    category: "테크·가전",
    creator: "Orbit Works",
    image: "/images/photo-1593062096033-9a26b09da705.jpg",
    evaluations: 286,
    purchase: 84,
    positive: 92,
    likes: 463,
    comments: 81,
    deepReviews: 17,
    score: 91,
    eligible: true,
  },
  {
    id: "quiet-keyboard",
    title: "밤에도 마음 편한 초저소음 기계식 키보드",
    description:
      "공동 주거와 늦은 밤 작업 환경을 위해 타건음과 진동을 줄인 모듈형 키보드입니다. 키감은 유지하면서 소음만 낮춥니다.",
    category: "테크·가전",
    creator: "키룸 스튜디오",
    image: "/images/photo-1587829741301-dc798b83add3.jpg",
    evaluations: 214,
    purchase: 78,
    positive: 88,
    likes: 351,
    comments: 63,
    deepReviews: 9,
    score: 88,
    eligible: false,
  },
  {
    id: "refill-cleaner",
    title: "필요한 만큼 만드는 고체 세정제 리필",
    description:
      "물에 한 알만 넣으면 다목적 세정제가 되는 고체 리필입니다. 일회용 플라스틱 용기와 배송 부피를 함께 줄입니다.",
    category: "친환경",
    creator: "리프랩",
    image: "/images/photo-1600857544200-b2f666a9a2ec.jpg",
    evaluations: 173,
    purchase: 74,
    positive: 86,
    likes: 297,
    comments: 48,
    deepReviews: 14,
    score: 85,
    eligible: false,
  },
  {
    id: "fold-bottle",
    title: "다 마시면 납작하게 접히는 데일리 보틀",
    description:
      "물을 다 마신 뒤 얇게 접어 가방에 넣을 수 있는 식품용 실리콘 보틀입니다. 세척과 건조가 쉽도록 입구 구조도 개선했습니다.",
    category: "라이프스타일",
    creator: "플랫데이",
    image: "/images/photo-1602143407151-7111542de6e8.jpg",
    evaluations: 168,
    purchase: 76,
    positive: 88,
    likes: 324,
    comments: 57,
    deepReviews: 16,
    score: 87,
    eligible: true,
  },
  {
    id: "pet-health-tag",
    title: "산책 습관을 기록하는 반려견 헬스 태그",
    description:
      "목줄에 가볍게 부착해 산책 시간과 활동량을 기록하고, 평소와 다른 움직임을 보호자에게 알려주는 방수 태그입니다.",
    category: "라이프스타일",
    creator: "윤서진",
    image: "/images/photo-1558788353-f76d92427f16.jpg",
    evaluations: 128,
    purchase: 69,
    positive: 80,
    likes: 221,
    comments: 39,
    deepReviews: 14,
    score: 82,
    eligible: false,
  },
  {
    id: "solo-meal-kit",
    title: "냉장고 공간까지 아끼는 1인분 밀키트",
    description:
      "재료를 낱개 소분하고 세로형 패키지에 담아 보관 부담을 줄인 주간 밀키트입니다. 원하는 메뉴만 골라 정기 배송받습니다.",
    category: "푸드",
    creator: "한끼연구소",
    image: "/images/photo-1547592180-85f173990554.jpg",
    evaluations: 96,
    purchase: 66,
    positive: 76,
    likes: 184,
    comments: 31,
    deepReviews: 13,
    score: 78,
    eligible: false,
  },
  {
    id: "local-walk-club",
    title: "동네의 숨은 길을 함께 걷는 산책 클럽",
    description:
      "취향과 걸음 속도가 비슷한 이웃을 연결하고, 동네 상점과 연계한 테마 산책 코스를 제안하는 커뮤니티 서비스입니다.",
    category: "라이프스타일",
    creator: "오하늘",
    image: "/images/photo-1518005020951-eccb494ad742.jpg",
    evaluations: 92,
    purchase: 68,
    positive: 76,
    likes: 176,
    comments: 34,
    deepReviews: 12,
    score: 78,
    eligible: false,
  },
  {
    id: "solid-shower-kit",
    title: "내 피부에 맞춰 조합하는 고체 샤워바 키트",
    description:
      "피부 고민과 선호하는 향을 고르면 샴푸, 세안, 바디용 미니 샤워바를 보내고 잘 맞는 제품만 정기 배송하는 체험 키트입니다.",
    category: "친환경",
    creator: "솝앤슬로우",
    image: "/images/photo-1600857544200-b2f666a9a2ec.jpg",
    evaluations: 98,
    purchase: 64,
    positive: 78,
    likes: 193,
    comments: 38,
    deepReviews: 13,
    score: 78,
    eligible: false,
  },
  {
    id: "commute-coffee-pass",
    title: "출근길 동네 카페를 잇는 커피 패스",
    description:
      "매일 다른 동네 카페에서 정해진 메뉴를 빠르게 픽업하고, 작은 매장의 한가한 시간대 주문을 늘려주는 월간 커피 구독입니다.",
    category: "푸드",
    creator: "모닝루트",
    image: "/images/photo-1495474472287-4d71bcdd2085.jpg",
    evaluations: 89,
    purchase: 67,
    positive: 75,
    likes: 165,
    comments: 29,
    deepReviews: 12,
    score: 76,
    eligible: false,
  },
];

export const fundings: Funding[] = [
  {
    id: "orbit-desk",
    title: "책상 위 10cm를 되찾는 Orbit Desk Dock",
    description:
      "노트북, 스마트폰, 케이블을 한 번에 정리하는 모듈형 알루미늄 데스크 독입니다. 286명의 아이디어 평가를 반영해 완성했습니다.",
    category: "테크·가전",
    creator: "Orbit Works",
    image: "/images/photo-1593062096033-9a26b09da705.jpg",
    raised: 38640000,
    goal: 15000000,
    backers: 612,
    days: 12,
    validated: true,
    ideaId: "orbit-desk",
    rewards: [
      {
        id: "orbit-early",
        title: "슈퍼 얼리버드",
        price: 59000,
        description:
          "Orbit Desk Dock 1개와 케이블 홀더 3개를 가장 먼저 받아보세요.",
      },
      {
        id: "orbit-duo",
        title: "워크메이트 세트",
        price: 109000,
        description:
          "Orbit Desk Dock 2개와 케이블 홀더 6개가 포함된 세트입니다.",
      },
    ],
  },
  {
    id: "morrow-lamp",
    title: "하루의 빛을 조율하는 Morrow 무드 램프",
    description:
      "아침에는 선명하게, 저녁에는 따뜻하게. 시간대에 맞춰 색온도가 자연스럽게 바뀌는 휴대용 조명입니다.",
    category: "홈리빙",
    creator: "스튜디오 모로우",
    image: "/images/photo-1507473885765-e6ed057f782c.jpg",
    raised: 21480000,
    goal: 12000000,
    backers: 338,
    days: 19,
    validated: false,
    rewards: [
      {
        id: "morrow-single",
        title: "얼리버드 램프",
        price: 69000,
        description: "Morrow 무드 램프 1개와 충전 케이블이 포함됩니다.",
      },
      {
        id: "morrow-pair",
        title: "베드사이드 페어",
        price: 129000,
        description: "침실 양쪽에 둘 수 있는 램프 2개 세트입니다.",
      },
    ],
  },
  {
    id: "fold-bottle",
    title: "다 마시면 얇아지는 Fold 데일리 보틀",
    description:
      "사용 후 납작하게 접어 가방에 넣는 식품용 실리콘 보틀입니다. 일상과 여행에서 부피 부담을 줄였습니다.",
    category: "라이프스타일",
    creator: "플랫데이",
    image: "/images/photo-1602143407151-7111542de6e8.jpg",
    raised: 12760000,
    goal: 10000000,
    backers: 421,
    days: 7,
    validated: true,
    ideaId: "fold-bottle",
    rewards: [
      {
        id: "fold-one",
        title: "Fold 보틀 1개",
        price: 29000,
        description: "원하는 색상의 500ml Fold 보틀과 전용 세척 솔을 드립니다.",
      },
      {
        id: "fold-family",
        title: "패밀리 컬러 세트",
        price: 79000,
        description: "서로 다른 색상의 Fold 보틀 3개로 구성된 세트입니다.",
      },
    ],
  },
  {
    id: "weekend-brew",
    title: "집에서도 균일한 한 잔, Weekend Brew Kit",
    description:
      "원두 계량부터 추출 시간까지 초보자도 쉽게 맞출 수 있도록 설계한 홈 브루잉 스타터 키트입니다.",
    category: "푸드",
    creator: "오후커피클럽",
    image: "/images/photo-1495474472287-4d71bcdd2085.jpg",
    raised: 6840000,
    goal: 9000000,
    backers: 146,
    days: 24,
    validated: false,
    rewards: [
      {
        id: "brew-starter",
        title: "스타터 키트",
        price: 49000,
        description: "드리퍼, 서버, 계량 스푼과 가이드 카드가 포함됩니다.",
      },
      {
        id: "brew-complete",
        title: "컴플리트 키트",
        price: 89000,
        description: "스타터 구성에 핸드밀과 시그니처 원두 200g을 더했습니다.",
      },
    ],
  },
];

export const evaluators: Evaluator[] = [
  {
    id: "seo-yuna",
    name: "서유나",
    role: "UX 리서처",
    reputation: 2840,
    tier: "Gold",
    reviews: 147,
    helpful: 932,
    fields: ["생산성", "디지털 제품", "홈오피스"],
    bio: "사람들이 제품을 처음 만나는 순간의 망설임을 관찰합니다. 구체적인 사용 맥락과 개선 가능성을 중심으로 평가해요.",
  },
  {
    id: "park-doyun",
    name: "박도윤",
    role: "제품 디자이너",
    reputation: 1735,
    tier: "Gold",
    reviews: 89,
    helpful: 514,
    fields: ["리빙", "하드웨어", "지속가능성"],
    bio: "작게 만들어 오래 쓰는 제품을 좋아합니다. 구조, 소재, 생산 가능성을 함께 살펴 실현 가능한 의견을 남깁니다.",
  },
  {
    id: "kim-jisoo",
    name: "김지수",
    role: "브랜드 마케터",
    reputation: 980,
    tier: "Silver",
    reviews: 52,
    helpful: 267,
    fields: ["푸드", "반려동물", "커뮤니티"],
    bio: "좋은 아이디어가 누구에게 어떤 언어로 닿아야 하는지 고민합니다. 구매 이유가 분명해지는 피드백을 지향해요.",
  },
];
