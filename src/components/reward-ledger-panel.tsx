import { rewardTierFor, type RewardEntry, type RewardSummary } from "@/lib/rewards";

const rewardNames: Record<RewardEntry["kind"], string> = {
  first_review: "최초 유효 평가",
  helpful: "받은 Helpful",
  ai_quality: "AI 품질 보상",
  adjustment: "보상 정정",
};
const number = new Intl.NumberFormat("ko-KR");
const delta = new Intl.NumberFormat("ko-KR", {signDisplay: "exceptZero"});
const timestamp = new Intl.DateTimeFormat("ko-KR", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul"});

export function RewardLedgerPanel({rewards, loading = false}: {rewards?: RewardSummary | null; loading?: boolean}) {
  return <section className="panel space-y-4 stitch-reward-panel" aria-label="REP·MP 보상">
    <div className="stitch-reward-heading"><div><span>TRUST & ACTIVITY</span><h2>REP·MP 보상</h2></div><p>커뮤니티에 기여한 활동을 원장 기준으로 확인합니다.</p></div>
    {loading ? <p role="status">보상 내역을 불러오는 중입니다.</p> : rewards ? <>
      <dl className="grid gap-4 sm:grid-cols-3 stitch-reward-summary">
        <div><dt>평가자 등급</dt><dd className="font-semibold">{rewardTierFor(rewards.rep)} · {number.format(rewards.rep)} REP</dd></div>
        <div><dt>잠정 MP</dt><dd className="font-semibold">{number.format(rewards.pending_mp)} MP</dd></div>
        <div><dt>사용 가능 MP</dt><dd className="font-semibold">아직 제공되지 않음</dd></div>
      </dl>
      <p className="info-note">REP와 잠정 MP는 원장 도입 이후 인정된 활동부터 반영합니다. 기존 평가와 Helpful은 활동 내역에 남습니다. MP는 대학 과제용 모의 포인트이며 확정·교환 기능은 준비되지 않았습니다.</p>
      {!rewards.entries.some(entry => entry.kind === "ai_quality") && <p>AI 품질 보상 · 미판정</p>}
      <h3 className="font-semibold stitch-ledger-title">최근 적립·정정</h3>
      {rewards.entries.length ? <ul className="stitch-ledger" aria-label="최근 적립과 정정 내역">
        {rewards.entries.map(entry => <li className="grid gap-1 border-t border-border py-3 sm:grid-cols-[1fr_auto]" key={entry.id}>
          <div>
            <p className="font-medium">{rewardNames[entry.kind]}</p>
            <time className="text-sm" dateTime={entry.created_at}>{timestamp.format(new Date(entry.created_at))}</time>
            {entry.reason && <p className="text-sm">{entry.reason}</p>}
            {entry.state === "cap_pending" && <p className="text-sm">일일 한도 초과로 미적립 · 이월 없음</p>}
          </div>
          <p className="text-sm sm:text-right">{delta.format(entry.rep_delta)} REP · {delta.format(entry.pending_mp_delta)} 잠정 MP</p>
        </li>)}
      </ul> : <p>아직 기록된 적립이나 정정이 없습니다.</p>}
    </> : <p role="status">보상 내역을 불러올 수 없습니다.</p>}
  </section>;
}
