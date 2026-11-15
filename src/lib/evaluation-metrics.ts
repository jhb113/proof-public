type Metrics = { evaluations: number; purchase: number; positive: number };
type Vote = { needed: string; purchase: string };
const round = (value: number) => Math.round(value * 100) / 100;

export function fundingScore(evaluations: number, purchase: number, positive: number) {
  return round(Math.min(evaluations / 100, 1) * 30 + purchase * 0.4 + positive * 0.3);
}

export function evaluationMetrics(base: Metrics, reviews: Vote[]) {
  const evaluations = base.evaluations + reviews.length;
  const purchase = evaluations
    ? (base.purchase * base.evaluations +
        reviews.filter((r) =>
          ["있어요", "구매/사용할 생각 있음"].includes(r.purchase),
        ).length *
          100) /
      evaluations
    : 0;
  const positive = evaluations
    ? (base.positive * base.evaluations +
        reviews.filter((r) => ["필요해요", "필요함"].includes(r.needed))
          .length *
          100) /
      evaluations
    : 0;
  return {
    evaluations,
    purchase: round(purchase),
    positive: round(positive),
    score: fundingScore(evaluations, purchase, positive),
  };
}
