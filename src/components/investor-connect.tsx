"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Search,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import type { InvestorInterest, InvestorProject } from "@/lib/investors";
import type { Idea } from "@/lib/mock";
import "./stitch-commerce.css";

const money = (amount: number) =>
  amount > 0 ? `${amount.toLocaleString("ko-KR")}원` : "창업자와 협의";

export function InvestorCard({
  project,
  idea,
}: {
  project: InvestorProject;
  idea: Idea;
}) {
  return (
    <article className="project-card investor-card">
      <div className="card-image">
        <Link href={`/investors/${project.id}`}>
          <Image
            src={idea.image}
            alt={idea.title}
            width={1200}
            height={800}
            unoptimized
          />
        </Link>
        {idea.eligible && (
          <span className="image-label validated">
            <ShieldCheck size={13} /> Community Validated
          </span>
        )}
      </div>
      <div className="card-body">
        <div className="card-meta">
          {idea.category}
          <span>{project.stage}</span>
        </div>
        <Link href={`/investors/${project.id}`}>
          <h3>{idea.title}</h3>
        </Link>
        <div className="investor-card-facts">
          <span>
            <BriefcaseBusiness size={14} /> 희망 투자금
            <b>{money(project.desiredAmount)}</b>
          </span>
          <span>
            <Users size={14} /> 팀 {project.teamSize}명
          </span>
        </div>
        <p className="investor-card-intent">투자 모집이 아닌 창업팀과의 연락·미팅 관심 연결</p>
        <div className="card-bottom">
          <span>{idea.evaluations.toLocaleString("ko-KR")}명 평가</span>
          <span>
            사용·구매 의향 <b>{idea.purchase}%</b>
          </span>
        </div>
      </div>
    </article>
  );
}

export function InvestorListing({
  items,
}: {
  items: { project: InvestorProject; idea: Idea }[];
}) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("전체");
  const stages = ["전체", ...Array.from(new Set(items.map(({ project }) => project.stage)))];
  const normalizedQuery = query.trim().toLocaleLowerCase("ko-KR");
  const visibleItems = items.filter(({ project, idea }) => {
    const matchesStage = stage === "전체" || project.stage === stage;
    const matchesQuery =
      !normalizedQuery ||
      `${idea.title} ${idea.category} ${idea.description} ${project.stage}`
        .toLocaleLowerCase("ko-KR")
        .includes(normalizedQuery);
    return matchesStage && matchesQuery;
  });

  return (
    <div className="investor-listing">
      <div className="page-heading investor-page-heading">
        <span className="eyebrow">INVESTOR CONNECT</span>
        <h1>검증된 가능성을 먼저 만나보세요</h1>
        <p>
          커뮤니티 검증을 통과하고 다음 성장을 준비하는 팀을 발견하고 직접
          대화를 시작할 수 있습니다.
        </p>
        <div className="investor-listing-actions">
          <Button asChild><Link href="/ideas">검증 프로젝트 살펴보기</Link></Button>
          <Button asChild variant="outline"><Link href="/dashboard">내 프로젝트 관리</Link></Button>
        </div>
      </div>
      <div className="investor-discovery-guide" aria-label="Investor Connect 이용 단계">
        <div><span>01</span><strong>검증 데이터 확인</strong><p>평가자 수와 사용 의향을 먼저 살펴봅니다.</p></div>
        <div><span>02</span><strong>사업 진행 상황 탐색</strong><p>문제, 해결책, 팀과 자금 사용 계획을 비교합니다.</p></div>
        <div><span>03</span><strong>관심 메시지 남기기</strong><p>연락 의향을 Mock으로 저장해 흐름을 체험합니다.</p></div>
      </div>
      <div className="info-note investor-disclaimer" role="note">
        <strong>연락 연결 전용 · 실제 투자 아님</strong>
        <span>Proof는 프로젝트와 잠재 투자자의 발견을 돕지만 투자금 결제, 지분 거래, 투자계약 체결 또는 주식·증권 판매를 제공하지 않습니다.</span>
      </div>
      <section className="commerce-catalog-heading">
        <div>
          <span className="eyebrow">SEEKING CONNECTION</span>
          <h2>연결을 기다리는 프로젝트</h2>
          <p>사업 단계와 커뮤니티 평가를 함께 비교하세요.</p>
        </div>
        <label className="commerce-search">
          <Search aria-hidden="true" />
          <span className="sr-only">투자 관심 프로젝트 검색</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="프로젝트 검색" />
        </label>
      </section>
      <div className="commerce-filter-row" aria-label="사업 단계 필터">
        {stages.map((item) => (
          <button key={item} type="button" className={stage === item ? "active" : ""} onClick={() => setStage(item)}>{item}</button>
        ))}
      </div>
      <div className="investor-catalog-layout">
        <div className="investor-list-stack">
          {visibleItems.map(({ project, idea }) => (
            <InvestorCard key={project.id} project={project} idea={idea} />
          ))}
          {visibleItems.length === 0 && <div className="commerce-empty"><h3>조건에 맞는 프로젝트가 없습니다</h3><p>검색어를 지우거나 다른 사업 단계를 선택해보세요.</p></div>}
        </div>
        <aside className="investor-connect-note">
          <span className="eyebrow">HOW IT WORKS</span>
          <h2>관심을 보내면 어떻게 되나요?</h2>
          <p>입력한 내용은 현재 브라우저의 Mock 상태에만 저장됩니다.</p>
          <ol>
            <li><b>프로젝트 확인</b><span>사업 정보와 검증 데이터를 비교합니다.</span></li>
            <li><b>관심 메시지 작성</b><span>관심 규모와 미팅 질문을 남깁니다.</span></li>
            <li><b>직접 협의</b><span>실제 연락과 계약은 Proof 밖에서 진행합니다.</span></li>
          </ol>
        </aside>
      </div>
    </div>
  );
}

export function InvestorDetail({
  project,
  idea,
  onInterest,
}: {
  project: InvestorProject;
  idea: Idea;
  onInterest: (
    interest: Omit<InvestorInterest, "id" | "createdAt">,
  ) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  function submitInterest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const investorName = String(form.get("investorName") ?? "").trim();
    const organization = String(form.get("organization") ?? "").trim();
    const amount = Number(form.get("amount"));
    const message = String(form.get("message") ?? "").trim();

    if (!investorName || !organization) {
      setError("투자자 이름과 회사/소속을 입력해주세요.");
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError("관심 투자 규모를 1원 이상 입력해주세요.");
      return;
    }
    if (message.length < 10) {
      setError("메시지를 10자 이상 입력해주세요.");
      return;
    }

    onInterest({
      projectId: project.id,
      investorName,
      organization,
      amount,
      message,
    });
    event.currentTarget.reset();
    setError("");
    setOpen(false);
  }

  const business = [
    ["Problem", project.problem],
    ["Solution", project.solution],
    ["Market", project.market],
    ["Business Model", project.businessModel],
    ["Progress", project.progress],
    ["Team", project.team],
  ];

  return (
    <div className="investor-detail">
      <Link className="back" href="/investors">
        <ArrowLeft size={15} /> 투자 프로젝트 둘러보기
      </Link>

      <section className="investor-hero commerce-detail-hero">
        <div className="investor-hero-image">
          <Image
            src={idea.image}
            alt={idea.title}
            width={1200}
            height={800}
            unoptimized
            priority
          />
        </div>
        <div className="investor-hero-copy">
          <div className="idea-heading-meta">
            <span className="badge">{idea.category}</span>
            {idea.eligible && (
              <span className="qualification-pill complete">
                <ShieldCheck size={14} /> Community Validated
              </span>
            )}
          </div>
          <h1>{idea.title}</h1>
          <p>{idea.description}</p>
          <div className="investor-hero-meta">
            <span>
              <Building2 size={16} /> {idea.creator}
            </span>
            <span>{project.stage}</span>
            <span>팀 {project.teamSize}명</span>
          </div>
          <div className="investor-ask">
            <span>희망 투자금</span>
            <strong>{money(project.desiredAmount)}</strong>
            <small>{project.investmentStage}</small>
          </div>
          <div className="investor-boundary-chip"><ShieldCheck size={16} /><span><b>Interest only</b> 투자 신청이나 계약이 아닌 연락 의향을 남깁니다.</span></div>
          <Button className="full" onClick={() => setOpen(true)}>
            투자 관심 보내기 <Send size={16} />
          </Button>
          <p className="investor-contact-note">
            연락 의향을 이 브라우저에 저장하는 체험입니다. 실제 발송은 하지 않습니다.
          </p>
        </div>
      </section>

      <section className="investor-validation panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">COMMUNITY VALIDATION</span>
            <h2>사용자 검증 결과</h2>
          </div>
          <Link href={`/ideas/${idea.id}`}>
            IDEA 평가 보기 <ArrowRight size={16} />
          </Link>
        </div>
        <div className="investor-validation-grid">
          <div className="investor-score">
            <span>Funding Score</span>
            <strong>{idea.score}<small> / 100</small></strong>
            <Progress value={idea.score} className="idea-progress" />
          </div>
          <div>
            <span>평가자 수</span>
            <strong>{idea.evaluations.toLocaleString("ko-KR")}명</strong>
          </div>
          <div>
            <span>긍정 평가</span>
            <strong>{idea.positive}%</strong>
          </div>
          <div>
            <span>사용·구매 의향</span>
            <strong>{idea.purchase}%</strong>
          </div>
        </div>
      </section>

      <div className="investor-detail-layout">
        <section className="investor-business">
          <span className="eyebrow">BUSINESS</span>
          <h2>사업을 어떻게 만들어가고 있나요?</h2>
          <div className="investor-business-grid">
            {business.map(([label, value]) => (
              <article className="panel" key={label}>
                <h3>{label}</h3>
                <p>{value}</p>
              </article>
            ))}
          </div>
        </section>

        <aside className="investor-investment panel">
          <span className="eyebrow">INVESTMENT</span>
          <h2>투자 논의 정보</h2>
          <dl>
            <div>
              <dt>희망 투자금</dt>
              <dd>{money(project.desiredAmount)}</dd>
            </div>
            <div>
              <dt>투자 단계</dt>
              <dd>{project.investmentStage}</dd>
            </div>
            <div>
              <dt>투자금 사용 계획</dt>
              <dd>{project.useOfFunds}</dd>
            </div>
          </dl>
          <div className="info-note">
            <CheckCircle2 size={17} /> 투자 조건과 계약은 Proof 밖에서 창업자와
            직접 협의합니다.
          </div>
          <ol className="investor-interest-steps">
            <li><span>1</span><p><b>관심 메시지 작성</b>이름, 소속, 관심 규모와 질문을 남깁니다.</p></li>
            <li><span>2</span><p><b>브라우저에 Mock 저장</b>Creator Dashboard에서 체험 기록을 확인합니다.</p></li>
            <li><span>3</span><p><b>직접 협의</b>실제 연락·검토·계약은 Proof 밖에서 진행합니다.</p></li>
          </ol>
          <p>
            Proof는 투자 중개사가 아니며 투자금 결제, 지분 거래, 계약 체결,
            주식 또는 증권 판매를 제공하지 않습니다.
          </p>
          <Button className="full" onClick={() => setOpen(true)}>
            투자 관심 보내기
          </Button>
        </aside>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError("");
        }}
      >
        <DialogContent className="proof-dialog investor-interest-dialog">
          <DialogHeader>
            <DialogTitle data-slot="dialog-title">
              투자 관심 보내기
            </DialogTitle>
            <DialogDescription>
              {idea.creator}에 대한 연락 의향을 체험용으로 저장합니다. 실제 투자나 계약은
              체결되지 않습니다.
            </DialogDescription>
          </DialogHeader>
          <div className="investor-dialog-boundary" role="note"><ShieldCheck size={17} /><div><strong>DEMO / 실제 투자 없음</strong><span>입력 내용은 연락 흐름을 보여주기 위한 Mock 기록입니다. 투자 청약, 결제, 지분·증권 거래는 이루어지지 않습니다.</span></div></div>
          <form className="form" onSubmit={submitInterest} noValidate>
            <label>
              투자자 이름
              <input name="investorName" required autoComplete="name" />
            </label>
            <label>
              회사/소속
              <input name="organization" required autoComplete="organization" />
            </label>
            <label>
              관심 투자 규모 (원)
              <input
                name="amount"
                type="number"
                min="1"
                step="1"
                required
                inputMode="numeric"
                placeholder="예: 50000000"
              />
            </label>
            <label>
              메시지
              <textarea
                name="message"
                required
                minLength={10}
                placeholder="팀에게 궁금한 점과 미팅 제안을 남겨주세요. (10자 이상)"
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="info-note">
              제출 내용은 이 브라우저에만 저장되며 실제로 발송되지 않습니다.
            </div>
            <Button type="submit">관심 메시지 보내기</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
