"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Gift, ShieldCheck, Ticket } from "lucide-react";
import { toast } from "sonner";
import { rewardTiers, tierBenefits, type RewardTier } from "@/lib/rewards";
import { formatMp, terms, tierLabel } from "@/lib/terms";
import "./funding.css";

type Item = {id: string; title: string; description: string; kind: "coupon" | "gift_card" | "goods"; mp_price: number; stock: number | null;
  min_tier: RewardTier; active: boolean; exchanged: number};
type Exchange = {id: string; kind: "shop" | "reward"; mp_spent: number; code: string; status: string; created_at: string; title: string; campaign_id: string | null};
type Mall = {signedIn: boolean; isOperator: boolean; status: {usable_mp: number; tier: RewardTier; mp_rate: number} | null; items: Item[]; exchanges: Exchange[]};

const kindLabels: Record<Item["kind"], string> = {coupon: "쿠폰", gift_card: "모의 상품권", goods: "굿즈·체험"};
const number = new Intl.NumberFormat("ko-KR");
const tierRank = (tier: RewardTier) => rewardTiers.findIndex(entry => entry.name === tier);

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as {error?: string}).error ?? "요청을 처리하지 못했습니다.");
  return data as T;
}

/** MP point mall, tier benefits and exchange history. Everything here is mock: no money, nothing ships. */
export function MpRewardsMall() {
  const [revision, setRevision] = useState(0);
  const [mall, setMall] = useState<Mall | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const requestIds = useRef(new Map<string, string>());
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/rewards/mall", {cache: "no-store", signal: abort.signal}).then(readJson<Mall>)
      .then(data => { setMall(data); setError(""); })
      .catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : "불러오지 못했습니다."); });
    return () => abort.abort();
  }, [revision]);

  async function exchange(item: Item) {
    if (!window.confirm(`${formatMp(item.mp_price)}로 '${item.title}'을(를) 교환할까요? 교환 후에는 취소할 수 없습니다.`)) return;
    const requestId = requestIds.current.get(item.id) ?? crypto.randomUUID();
    requestIds.current.set(item.id, requestId);
    setBusy(item.id);
    try {
      const data = await readJson<{code: string}>(await fetch("/api/rewards/mall", {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({itemId: item.id, requestId})}));
      toast.success(`교환했어요. 교환 코드 ${data.code} (모의)`);
      requestIds.current.delete(item.id);
      setRevision(value => value + 1);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "교환하지 못했습니다.");
      if (!(reason instanceof TypeError)) requestIds.current.delete(item.id);
    } finally { setBusy(null); }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!mall) return <div className="proof-skeleton" role="status"><span>포인트 교환소를 불러오고 있어요</span><div aria-hidden="true" /></div>;
  const status = mall.status;
  return <section className="mp-mall" aria-labelledby="mp-mall-title">
    <header className="funding-catalog-head">
      <p className="funding-demo-note" role="note"><ShieldCheck size={16} aria-hidden="true" /><span><b>시연용 · 실제 교환·배송 없음</b> 교환 코드는 시연용이며 어디에서도 사용할 수 없습니다.</span></p>
      <h1 id="mp-mall-title">포인트 교환소</h1>
      <p>평가와 &lsquo;{terms.helpful}&rsquo;로 모은 포인트를 상품, 펀딩 리워드, 후원 할인으로 바꿀 수 있습니다. 활동 점수가 쌓여 등급이 오르면 포인트의 가치와 교환 가능한 상품이 늘어납니다. <Link href="/guide">포인트 규칙 보기</Link></p>
    </header>

    {status ? <dl className="mp-mall-status">
      <div><dt>사용 가능 포인트</dt><dd>{formatMp(status.usable_mp)}</dd></div>
      <div><dt>내 등급</dt><dd>{tierLabel(status.tier)}</dd></div>
      <div><dt>후원 할인 가치</dt><dd>1P = {status.mp_rate}원</dd></div>
    </dl> : <p className="info-note"><Link href="/auth/login?next=/rewards">로그인</Link>하면 보유 포인트와 등급 혜택을 확인하고 교환할 수 있습니다.</p>}

    <section aria-labelledby="mp-tier-title" className="mp-tier-table">
      <h2 id="mp-tier-title"><ShieldCheck size={18} aria-hidden="true" /> 등급별 혜택</h2>
      <table>
        <thead><tr><th scope="col">등급</th><th scope="col">필요 활동 점수</th><th scope="col">혜택</th></tr></thead>
        <tbody>{rewardTiers.map(tier => <tr key={tier.name} aria-current={status?.tier === tier.name ? "true" : undefined}>
          <th scope="row">{tierLabel(tier.name)}{status?.tier === tier.name ? " (내 등급)" : ""}</th><td>{number.format(tier.minimum)}</td><td>{tierBenefits[tier.name].perks}</td>
        </tr>)}</tbody>
      </table>
      <p className="funding-muted">펀딩 리워드 중 창작자가 &lsquo;평가자 전용 포인트 교환&rsquo;으로 내놓은 수량은 각 펀딩 페이지에서 포인트로 바로 받을 수 있습니다. <Link href="/funding">펀딩 둘러보기</Link></p>
    </section>

    <section aria-labelledby="mp-items-title">
      <h2 id="mp-items-title"><Gift size={18} aria-hidden="true" /> 교환 상품</h2>
      {mall.items.length ? <ul className="mp-item-grid">{mall.items.map(item => {
        const left = item.stock === null ? null : item.stock - item.exchanged;
        const locked = status ? tierRank(status.tier) < tierRank(item.min_tier) : false;
        const short = status ? status.usable_mp < item.mp_price : false;
        return <li key={item.id} className="mp-item" data-inactive={!item.active || undefined}>
          <span className="mp-item-kind">{kindLabels[item.kind]}{item.min_tier !== "Newcomer" ? ` · ${tierLabel(item.min_tier)} 이상` : ""}{!item.active ? " · 비공개" : ""}</span>
          <h3>{item.title}</h3>
          <p>{item.description}</p>
          <footer>
            <b>{formatMp(item.mp_price)}</b>
            <small>{left === null ? "수량 제한 없음" : left > 0 ? `남은 수량 ${left}` : "품절"}</small>
          </footer>
          <button type="button" className="stitch-button full" data-tone="primary" data-shape="pill"
            disabled={!mall.signedIn || !item.active || busy === item.id || locked || short || left === 0}
            onClick={() => void exchange(item)}>
            {!mall.signedIn ? "로그인 후 교환" : locked ? `${tierLabel(item.min_tier)} 등급부터` : left === 0 ? "품절" : short ? "포인트 부족" : "포인트로 교환"}
          </button>
          {mall.isOperator && <ItemForm item={item} onSaved={() => setRevision(value => value + 1)} />}
        </li>;
      })}</ul> : <p className="info-note">아직 교환할 수 있는 상품이 없습니다.</p>}
      {mall.isOperator && <div className="mp-item-new"><h3>운영자: 새 교환 상품</h3><ItemForm onSaved={() => setRevision(value => value + 1)} /></div>}
    </section>

    {mall.signedIn && <section aria-labelledby="mp-history-title">
      <h2 id="mp-history-title"><Ticket size={18} aria-hidden="true" /> 내 교환 내역</h2>
      {mall.exchanges.length ? <ul className="mp-history">{mall.exchanges.map(row => <li key={row.id}>
        <div><b>{row.title}</b><small>{row.kind === "shop" ? "교환 상품" : "펀딩 리워드"} · {new Date(row.created_at).toLocaleString("ko-KR")}</small></div>
        <code>{row.code}</code>
        <span>-{formatMp(row.mp_spent)}</span>
        {row.campaign_id && <Link href={`/funding/${row.campaign_id}`}>펀딩 보기</Link>}
      </li>)}</ul> : <p className="info-note">아직 교환 내역이 없습니다.</p>}
    </section>}
  </section>;
}

function ItemForm({item, onSaved}: {item?: Item; onSaved: () => void}) {
  const [open, setOpen] = useState(!item);
  const [saving, setSaving] = useState(false);
  if (!open) return <button type="button" className="funding-mp-offer-toggle" onClick={() => setOpen(true)}>상품 수정</button>;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await readJson(await fetch("/api/rewards/mall/items", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({
        id: item?.id ?? null, title: form.get("title"), description: form.get("description"), kind: form.get("kind"),
        mpPrice: Number(form.get("mpPrice")), stock: form.get("stock") ? Number(form.get("stock")) : null,
        minTier: form.get("minTier"), active: form.get("active") === "on",
      })}));
      toast.success(item ? "상품을 수정했어요." : "상품을 등록했어요.");
      if (item) setOpen(false); else event.currentTarget.reset();
      onSaved();
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : "저장하지 못했습니다."); }
    finally { setSaving(false); }
  }
  return <form className="funding-mp-offer" onSubmit={submit}>
    <label>상품명<input name="title" required minLength={2} maxLength={60} defaultValue={item?.title} /></label>
    <label>설명<input name="description" required minLength={5} maxLength={300} defaultValue={item?.description} /></label>
    <label>종류<select name="kind" defaultValue={item?.kind ?? "coupon"}>{Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label>필요 포인트<input name="mpPrice" type="number" min={1} max={100000} required defaultValue={item?.mp_price ?? 20} /></label>
    <label>수량 (비우면 제한 없음)<input name="stock" type="number" min={1} max={100000} defaultValue={item?.stock ?? undefined} /></label>
    <label>교환 가능 등급<select name="minTier" defaultValue={item?.min_tier ?? "Newcomer"}>{rewardTiers.map(tier => <option key={tier.name} value={tier.name}>{tierLabel(tier.name)}</option>)}</select></label>
    <label className="check-label"><input name="active" type="checkbox" defaultChecked={item?.active ?? true} />공개</label>
    <span><button type="submit" className="stitch-button" data-tone="primary" data-shape="pill" disabled={saving}>{item ? "수정 저장" : "등록"}</button>
      {item && <button type="button" className="stitch-button" data-shape="pill" onClick={() => setOpen(false)}>닫기</button>}</span>
  </form>;
}
