import type { Idea } from "@/lib/mock";

export type InvestorProject = {
  id: string;
  ideaId: string;
  stage: string;
  desiredAmount: number;
  teamSize: number;
  problem: string;
  solution: string;
  market: string;
  businessModel: string;
  progress: string;
  team: string;
  useOfFunds: string;
  investmentStage: string;
};

export type InvestorInterest = {
  id: string;
  projectId: string;
  investorName: string;
  organization: string;
  amount: number;
  message: string;
  createdAt: string;
};

export const investorProjects: InvestorProject[] = [
  {
    id: "focus-timer",
    ideaId: "focus-timer",
    stage: "작동 시제품",
    desiredAmount: 150_000_000,
    teamSize: 3,
    problem:
      "스마트폰 기반 집중 도구는 알림과 다른 앱의 유혹 때문에 오히려 몰입을 끊기도 합니다.",
    solution:
      "휴대폰을 보지 않고 다이얼 한 번으로 집중을 시작하고 기록하는 독립형 데스크 타이머를 만듭니다.",
    market:
      "재택근무자, 수험생, 집중 루틴을 만들고 싶은 지식 근로자를 초기 사용자로 보고 있습니다.",
    businessModel:
      "기기 판매를 중심으로 팀용 몰입 리포트와 액세서리 확장을 검토하고 있습니다.",
    progress:
      "기능 시제품을 제작했고 커뮤니티 평가를 바탕으로 조작감과 기록 방식을 개선하고 있습니다.",
    team:
      "제품 기획, 산업 디자인, 임베디드 개발 경험을 가진 3명이 함께하고 있습니다.",
    useOfFunds:
      "금형과 인증 준비 45%, 초도 생산 35%, 소프트웨어 및 사용자 테스트 20%",
    investmentStage: "Pre-Seed",
  },
  {
    id: "orbit-desk",
    ideaId: "orbit-desk",
    stage: "양산 준비",
    desiredAmount: 300_000_000,
    teamSize: 5,
    problem:
      "노트북 중심 업무 환경에서는 거치대와 충전 케이블이 분리되어 책상 공간과 이동성이 떨어집니다.",
    solution:
      "노트북, 스마트폰, 케이블을 하나의 확장형 알루미늄 구조로 정리하는 모듈형 데스크 독입니다.",
    market:
      "홈오피스 사용자와 하이브리드 근무 조직을 중심으로 데스크 액세서리 시장에 진입하려 합니다.",
    businessModel:
      "본체와 확장 모듈의 직접 판매, 기업용 대량 공급을 주요 수익 모델로 계획하고 있습니다.",
    progress:
      "사용성 시제품 검증과 커뮤니티 평가를 마쳤으며 생산 파트너와 초도 양산 조건을 조율 중입니다.",
    team:
      "하드웨어 설계, 산업 디자인, 제조 운영, 브랜드 경험을 가진 5명의 팀입니다.",
    useOfFunds:
      "초도 생산 50%, 금형 및 품질 검증 30%, 유통과 브랜드 운영 20%",
    investmentStage: "Seed",
  },
  {
    id: "fold-bottle",
    ideaId: "fold-bottle",
    stage: "시장 검증",
    desiredAmount: 200_000_000,
    teamSize: 4,
    problem:
      "다회용 물병은 사용 후에도 부피가 그대로여서 휴대가 번거롭고 꾸준한 사용을 방해합니다.",
    solution:
      "물을 다 마신 뒤 납작하게 접히고 세척과 건조가 쉬운 식품용 실리콘 보틀을 제공합니다.",
    market:
      "출퇴근, 여행, 아웃도어 상황에서 휴대성을 중시하는 소비자를 우선 고객으로 설정했습니다.",
    businessModel:
      "보틀과 교체 부품의 직접 판매, 라이프스타일 브랜드 협업을 계획하고 있습니다.",
    progress:
      "소재와 접힘 구조를 검증한 시제품을 보유하고 있으며 평가 의견을 반영해 입구 구조를 개선했습니다.",
    team:
      "생활용품 기획, 소재 개발, 제품 디자인, 커머스 운영 담당 4명이 참여하고 있습니다.",
    useOfFunds:
      "제품 인증과 금형 40%, 초도 생산 40%, 사용자 테스트와 유통 준비 20%",
    investmentStage: "Pre-Seed",
  },
];

export function makeInvestorProject(idea: Idea): InvestorProject {
  const existing = investorProjects.find((project) => project.ideaId === idea.id);
  if (existing) return existing;

  return {
    id: idea.id,
    ideaId: idea.id,
    stage: "투자자 연결 준비",
    desiredAmount: 0,
    teamSize: 1,
    problem: `${idea.description} 이 아이디어가 해결하려는 문제를 창작자가 정리하고 있습니다.`,
    solution: `${idea.title}의 구체적인 제품·서비스 구현 방식을 준비하고 있습니다.`,
    market: "초기 고객과 시장 범위를 검증 자료를 바탕으로 준비하고 있습니다.",
    businessModel: "수익 모델과 가격 정책을 준비하고 있습니다.",
    progress: "Community Validation 결과를 바탕으로 다음 실행 계획을 준비하고 있습니다.",
    team: `${idea.creator}가 핵심 역할과 필요한 팀 구성을 준비하고 있습니다.`,
    useOfFunds: "희망 투자금과 사용 계획을 준비하고 있습니다.",
    investmentStage: "협의 준비",
  };
}
