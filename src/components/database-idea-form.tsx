"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Database, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import {
  ideaCategories,
  validateIdeaInput,
  type DatabaseIdea,
  type IdeaInput,
} from "@/lib/ideas/types";

type IdeaResult = { idea?: DatabaseIdea; error?: string; ok?: boolean };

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
    };
    const validation = validateIdeaInput(candidate);
    if (validation.error) {
      setError(validation.error);
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(
        editing ? `/api/ideas/${idea!.id}` : "/api/ideas",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(validation.data),
        },
      );
      const result = await responseBody(response);
      if (!response.ok || !result.idea) {
        throw new Error(result.error || "아이디어를 저장할 수 없습니다.");
      }
      await reload();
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
      "이 아이디어를 삭제할까요? 저장소에서 삭제되며 되돌릴 수 없습니다.",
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
        </section>
        {error && (
          <p className="backend-error" role="alert">
            {error}
          </p>
        )}
        <div className="database-form-actions">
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
    </div>
  );
}
