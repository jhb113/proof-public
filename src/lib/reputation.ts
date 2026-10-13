export const reputationTiers = [
  { name: "New", minimum: 0 },
  { name: "Bronze", minimum: 100 },
  { name: "Silver", minimum: 500 },
  { name: "Gold", minimum: 1500 },
  { name: "Expert", minimum: 3000 },
] as const;

export function reputationLevel(reputation: number) {
  const index = reputationTiers.findLastIndex(tier => reputation >= tier.minimum);
  const current = reputationTiers[Math.max(0, index)];
  const next = reputationTiers[index + 1];
  return { current, next, remaining: next ? Math.max(0, next.minimum - reputation) : 0,
    progress: next ? Math.min(100, Math.max(0, (reputation - current.minimum) / (next.minimum - current.minimum) * 100)) : 100 };
}
export const tierFor = (reputation: number) => reputationLevel(reputation).current.name;

export function seededReview(category: string, index: number) {
  return {
    good: index === 0 ? `${category} 분야에서 매일 겪는 불편을 구체적으로 다룬 점이 좋아요. 기존 방식보다 사용 과정을 줄일 수 있을 것 같습니다.` : "해결하려는 문제에 공감합니다. 기능을 늘리기보다 하나의 사용 경험에 집중한 방향이 좋아요.",
    improve: index === 0 ? "실제 사용 과정을 보여주는 시제품 영상과 기존 제품 대비 차이를 확인하고 싶어요." : "가격과 유지 관리 방식에 따라 구매 판단이 달라질 것 같아요. 다양한 환경의 사용자 테스트 결과를 추가해주세요.",
    helpful: 24 - Math.min(index, 1) * 9,
  };
}
