"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Database, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import {
  ideaCategories,
  developmentStages,
  validateIdeaInput,
  type DatabaseIdea,
  type IdeaInput,
} from "@/lib/ideas/types";

type IdeaResult = { idea?: DatabaseIdea; error?: string; ok?: boolean; pending?: boolean };
type HistoryItem = {revision:number;version:number;decision:string;reason:string;change_kind:string;created_at:string};

async function responseBody(response: Response): Promise<IdeaResult> {
  return ((await response.json().catch(() => null)) as IdeaResult | null) ?? {};
}

function BackendUnavailable() {
  return (
    <div className="backend-shell">
      <div className="panel backend-state">
        <Database />
        <h1>아이디어 저장소 연결 준비 중</h1>
        <p>
          서비스 데이터베이스 설정이 끝나면 로그인한 사용자가 실제 아이디어를
          등록하고 수정할 수 있습니다. 기존 체험용 데이터는 변경되지 않습니다.
        </p>
        <Button asChild variant="outline">
          <Link href="/ideas">아이디어 둘러보기</Link>
        </Button>
      </div>
    </div>
  );
}

export function DatabaseIdeaForm({ idea }: { idea?: DatabaseIdea }) {
  const router = useRouter();
  const { configured, loading, user, reload } = useIdeaBackend();
  const [visibility, setVisibility] = useState<"published" | "draft">(idea?.visibility ?? "published");
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{title:string;summary:string;problem:string;solution:string;target:string} | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [pending, setPending] = useState(false);
  const createKey = useRef<string | null>(null);
  const editing = Boolean(idea);
  const ownsIdea = Boolean(user && idea && user.id === idea.authorId);
  const nextPath = editing ? `/ideas/${idea!.id}/edit` : "/ideas/new";

  if (loading) {
    return (
      <div className="backend-shell">
        <div className="panel backend-state" role="status">
          <Database />
          <h1>계정과 아이디어를 확인하고 있어요</h1>
        </div>
      </div>
    );
  }
  if (!configured) return <BackendUnavailable />;
  if (!user) {
    return (
      <div className="backend-shell">
        <div className="panel backend-state">
          <ShieldCheck />
          <h1>로그인이 필요합니다</h1>
          <p>아이디어 작성자 ID는 로그인한 계정으로 서버에서 저장됩니다.</p>
          <Button asChild>
            <Link href={`/auth/login?next=${encodeURIComponent(nextPath)}`}>
              로그인하고 계속하기 <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
    );
  }
  if (user.emailConfirmed === false) return <div className="backend-shell panel backend-state">
    <h1>이메일 확인이 필요합니다</h1><p>가입할 때 받은 확인 링크를 연 뒤 다시 로그인해주세요.</p>
    <Button asChild variant="outline"><Link href={`/auth/login?next=${encodeURIComponent(nextPath)}`}>다시 로그인</Link></Button>
  </div>;
  if (editing && !ownsIdea) {
    return (
      <div className="backend-shell">
        <div className="panel backend-state">
          <ShieldCheck />
          <h1>수정 권한이 없습니다</h1>
          <p>작성자만 자신의 아이디어를 수정하거나 삭제할 수 있습니다.</p>
          <Button asChild variant="outline">
            <Link href={`/ideas/${idea!.id}`}>아이디어로 돌아가기</Link>
          </Button>
        </div>
      </div>
    );
  }

  async function restore() {
    if (!idea) return;
    setSubmitting(true);
    try {
      const response=await fetch(`/api/ideas/${idea.id}`,{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
      const result=await responseBody(response);
      if (!response.ok) throw new Error(result.error ?? "복구하지 못했습니다.");
      await reload();
    } catch (reason) {setError(reason instanceof Error ? reason.message : "복구하지 못했습니다.");}
    finally {setSubmitting(false);}
  }

  if (idea?.deletedAt) {
    const expired = idea.canRestore === false;
    return <div className="backend-shell panel backend-state">
      <h1>삭제 요청된 아이디어</h1>
      <p>{expired ? "복구 기간이 종료되었습니다. 공개되지 않으며 최종 개인정보 처리를 기다립니다." : "공개 목록에서 숨겼습니다. 삭제 요청 후 7일 안에 복구할 수 있습니다."}</p>
      {error && <p role="alert">{error}</p>}
      {!expired && <Button onClick={() => void restore()} disabled={submitting}>아이디어 복구</Button>}
      <Link href="/dashboard">내 대시보드</Link>
    </div>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const candidate: IdeaInput = {
      title: String(form.get("title") ?? ""),
      problem: String(form.get("problem") ?? ""),
      solution: String(form.get("solution") ?? ""),
      category: String(form.get("category") ?? ""),
      visibility:
        form.get("visibility") === "draft" ? "draft" : "published",
      summary: String(form.get("summary") ?? ""),
      target_audience: String(form.get("target_audience") ?? ""),
      development_stage: String(form.get("development_stage") ?? ""),
      details: String(form.get("details") ?? ""),
      evidence_url: String(form.get("evidence_url") ?? ""),
    };
    const validation = validateIdeaInput(candidate);
    if (validation.error) {
      setError(validation.error);
      return;
    }
    setSubmitting(true);
    try {
      const paths = form.get("replace_media") ? [] : [...(idea?.mediaPaths ?? [])];
      const files = form.getAll("media").filter((file): file is File => file instanceof File && file.size > 0);
      if (paths.length + files.length > 4 || files.some(file => file.size > 4*1024*1024)) throw new Error("이미지는 4MB 이하로 최대 4개까지 첨부할 수 있습니다.");
      for (const file of files) {
        const upload = await fetch("/api/ideas/media",{method:"POST",headers:{"Content-Type":file.type},body:file});
        const result = await upload.json();
        if (!upload.ok || !result.path) throw new Error(result.error ?? "이미지를 업로드하지 못했습니다.");
        paths.push(result.path);
      }
      const response = await fetch(
        editing ? `/api/ideas/${idea!.id}` : "/api/ideas",
        {
          method: editing ? "PATCH" : "POST",
          headers: {"Content-Type":"application/json", ...(editing ? {} : {"Idempotency-Key":createKey.current ??= crypto.randomUUID()})},
          credentials: "same-origin",
          body: JSON.stringify({...validation.data,media_paths:paths,...(editing ? {
            revision:idea?.revision ?? 1, changeKind:String(form.get("changeKind")), reason:String(form.get("reason")),
          } : {})}),
        },
      );
      const result = await responseBody(response);
      if (!response.ok || !result.idea) {
        throw new Error(result.error || "아이디어를 저장할 수 없습니다.");
      }
      await reload();
      if (result.pending) {
        setPending(true);
        return;
      }
      router.push(`/ideas/${result.idea.id}`);
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "아이디어를 저장할 수 없습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function remove() {
    if (!idea) return;
    const approved = window.confirm(
      "이 아이디어를 숨기고 삭제를 요청할까요? 7일 안에 복구할 수 있습니다.",
    );
    if (!approved) return;
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`/api/ideas/${idea.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const result = await responseBody(response);
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "아이디어를 삭제할 수 없습니다.");
      }
      await reload();
      router.push("/ideas");
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "아이디어를 삭제할 수 없습니다.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="form-wrap backend-shell">
      {editing && (
        <Link className="back" href={`/ideas/${idea!.id}`}>
          <ArrowLeft /> 아이디어로 돌아가기
        </Link>
      )}
      <div className="backend-heading">
        <span className="eyebrow">
          {editing ? "아이디어 수정" : "아이디어 등록"}
        </span>
        <h1>{editing ? "아이디어를 다듬어보세요" : "어떤 가능성을 발견했나요?"}</h1>
        <p>
          {editing
            ? "작성자 계정으로 공개 정보와 공개 상태를 수정합니다."
            : "로그인한 계정이 작성자로 기록되고 다른 브라우저에서도 공개됩니다."}
        </p>
      </div>
      <form className="panel form database-idea-form" onSubmit={submit} aria-busy={submitting || deleting}>
        <div className="database-owner-note">
          <ShieldCheck />
          <span>
            작성자 <b>{user.displayName}</b> · 작성자 ID는 서버가 설정합니다.
          </span>
        </div>
        <section className="database-form-section" aria-labelledby="idea-basics-heading">
          <div className="database-section-heading">
            <span>01</span><div><h2 id="idea-basics-heading">프로젝트 기본 정보</h2><p>아이디어를 한눈에 구분할 수 있는 이름과 분야를 정해주세요.</p></div>
          </div>
          <div className="database-field-grid">
            <label>
              아이디어 이름
              <input name="title" required minLength={5} maxLength={80} defaultValue={idea?.title} placeholder="아이디어를 설명하는 명확한 이름" />
              <small>5–80자 · 해결하려는 대상을 함께 드러내면 좋아요.</small>
            </label>
            <label>
              주요 분야
              <select name="category" defaultValue={idea?.category ?? ideaCategories[0]}>
                {ideaCategories.map((category) => <option key={category}>{category}</option>)}
              </select>
              <small>가장 가까운 분야 하나를 선택해주세요.</small>
            </label>
          </div>
          <label>한 줄 소개<input name="summary" required minLength={5} maxLength={160} defaultValue={idea?.summary ?? idea?.sample?.summary} /></label>
          <label>대상 사용자<input name="target_audience" required minLength={5} maxLength={400} defaultValue={idea?.targetAudience ?? idea?.sample?.targetAudience} /></label>
          <label>개발 단계 · 작성자 자가 신고<select name="development_stage" defaultValue={idea?.developmentStage ?? idea?.sample?.developmentStage ?? developmentStages[0]}>
            {developmentStages.map(stage => <option key={stage}>{stage}</option>)}
          </select></label>
        </section>

        <section className="database-form-section" aria-labelledby="idea-story-heading">
          <div className="database-section-heading">
            <span>02</span><div><h2 id="idea-story-heading">문제와 해결 방법</h2><p>누구의 어떤 문제인지, 제안하는 변화가 무엇인지 구체적으로 적어주세요.</p></div>
          </div>
          <label>
            어떤 불편을 해결하나요?
            <textarea name="problem" required minLength={15} maxLength={8000} defaultValue={idea?.problem} placeholder="문제를 겪는 사람과 상황, 현재 대안의 한계를 설명해주세요." />
            <small>구체적인 사용 장면을 포함하면 평가자가 더 정확히 판단할 수 있어요.</small>
          </label>
          <label>
            어떻게 해결할 수 있나요?
            <textarea name="solution" required minLength={15} maxLength={8000} defaultValue={idea?.solution} placeholder="핵심 기능과 기존 방식과의 차이를 설명해주세요." />
            <small>완성된 제품이 아니어도 괜찮아요. 검증하고 싶은 가설을 중심으로 작성해주세요.</small>
          </label>
          <label>자유 상세 설명<textarea name="details" maxLength={8000} defaultValue={idea?.details} /></label>
          <label>참고 자료 및 증빙 링크<input type="url" name="evidence_url" maxLength={500} defaultValue={idea?.evidenceUrl} placeholder="https://" /></label>
          <label>대표 이미지 및 첨부 이미지<input type="file" name="media" multiple accept="image/jpeg,image/png,image/webp" /><small>첫 이미지가 대표 이미지입니다. JPEG, PNG, WebP · 4MB 이하 · 최대 4개</small></label>
          {!!idea?.mediaPaths?.length && <label className="check-label"><input type="checkbox" name="replace_media" />기존 첨부 전체 교체 또는 제거</label>}
        </section>

        <section className="database-form-section database-publish-section" aria-labelledby="idea-publish-heading">
          <div className="database-section-heading">
            <span>03</span><div><h2 id="idea-publish-heading">공개 설정</h2><p>지금 바로 평가를 받을지, 초안으로 더 다듬을지 선택하세요.</p></div>
          </div>
          <label>
            공개 상태
            <select name="visibility" value={visibility} onChange={event => setVisibility(event.target.value === "draft" ? "draft" : "published")}>
              <option value="published">공개 · 다른 사용자도 조회 가능</option>
              <option value="draft">초안 · 작성자만 조회 가능</option>
            </select>
          </label>
          <p className="database-visibility-note" role="status">
            {visibility === "draft" ? "초안은 내 계정에서만 볼 수 있으며 언제든 공개로 전환할 수 있어요." : "공개하면 다른 사용자가 아이디어를 읽고 평가할 수 있어요."}
          </p>
          {editing && <>
            <label>변경 유형<select name="changeKind"><option value="minor">경미한 수정</option><option value="major">중요한 수정 · 심사 대기</option><option value="fundamental">본질적인 수정 · 심사 대기</option></select></label>
            <label>변경 사유<input name="reason" minLength={3} maxLength={400} required /></label>
          </>}
        </section>
        {pending && <p role="status" className="info-note">변경을 심사 대기로 저장했습니다. 공개된 내용은 승인될 때까지 유지됩니다.</p>}
        {error && (
          <p className="backend-error" role="alert">
            {error}
          </p>
        )}
        <div className="database-form-actions">
          <Button type="button" variant="outline" onClick={event => {
            const form = event.currentTarget.form;
            if (!form) return;
            const data = new FormData(form);
            setPreview({title:String(data.get("title") ?? ""),summary:String(data.get("summary") ?? ""),
              problem:String(data.get("problem") ?? ""),solution:String(data.get("solution") ?? ""),target:String(data.get("target_audience") ?? "")});
          }}>작성 중 미리보기</Button>
          <Button type="submit" disabled={submitting || deleting}>
            {submitting ? "저장 중..." : editing ? "저장하기" : visibility === "draft" ? "초안 저장하기" : "아이디어 공개하기"}
            {!submitting && <ArrowRight />}
          </Button>
          {editing && (
            <Button
              type="button"
              variant="outline"
              className="database-delete"
              disabled={submitting || deleting}
              onClick={() => void remove()}
            >
              <Trash2 /> {deleting ? "삭제 중..." : "삭제하기"}
            </Button>
          )}
        </div>
      </form>
      {preview && <section className="panel backend-state" aria-label="작성 중 미리보기">
        <h2>{preview.title || "제목 없음"}</h2><p>{preview.summary}</p>
        <dl className="editorial-story"><dt>문제</dt><dd>{preview.problem}</dd><dt>해결 방법</dt><dd>{preview.solution}</dd><dt>대상 사용자</dt><dd>{preview.target}</dd></dl>
        <Button type="button" variant="outline" onClick={() => setPreview(null)}>미리보기 닫기</Button>
      </section>}
      {idea && <section className="panel backend-state" aria-label="변경 이력">
        <h2>버전 {idea.version ?? 1} · 변경 이력</h2>
        <Button variant="outline" onClick={async () => {
          try {
            const result=await fetch(`/api/ideas/${idea.id}/history`,{cache:"no-store"});
            const data=await result.json();
            if (!result.ok) throw new Error(data.error ?? "변경 이력을 불러오지 못했습니다.");
            setHistory(data.history);
          } catch (reason) {setError(reason instanceof Error ? reason.message : "변경 이력을 불러오지 못했습니다.");}
        }}>변경 이력 보기</Button>
        {history && (history.length ? <ol>{history.map(item => <li key={item.revision}>변경 {item.revision} · 버전 {item.version} · {item.decision==="pending" ? "심사 대기" : "반영"} · {item.reason} · {item.created_at.slice(0,10)}</li>)}</ol> : <p>등록 이후 변경 이력이 없습니다.</p>)}
      </section>}
    </div>
  );
}
