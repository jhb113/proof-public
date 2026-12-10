"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { RichIdeaContent } from "@/components/rich-idea-content";
import { legacyRichContent, richMediaPaths, richPlainText, validateRichContent, withRichImageIds, type RichDocument } from "@/lib/ideas/rich-content";
import { ArrowLeft, ArrowRight, Database, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIdeaBackend } from "@/components/idea-backend-provider";
import { PublishGuide, QuestionsEditor, SolutionAccessPicker, WritingCheck, fromQuestionDrafts, toQuestionDrafts, type QuestionDraft } from "@/components/idea-writing-aids";
import { isSolutionAccess, validateQuestions, type SolutionAccess } from "@/lib/ideas/questions";
import "./stitch-idea-writer.css";
import {
  ideaCategories,
  developmentStages,
  validateIdeaInput,
  type DatabaseIdea,
  type IdeaInput,
} from "@/lib/ideas/types";

type IdeaResult = { idea?: DatabaseIdea; error?: string; ok?: boolean; pending?: boolean };
type HistoryItem = {revision:number;version:number;decision:string;reason:string;change_kind:string;created_at:string;decision_note?:string|null};
type EditorDraft = {payload:Record<string,unknown>;baseRevision:number|null;updatedAt:string};
const IdeaRichEditor = dynamic(()=>import("@/components/idea-rich-editor").then(module=>module.IdeaRichEditor),{ssr:false,loading:()=> <p role="status">편집기를 준비하고 있습니다.</p>});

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
  const [preview, setPreview] = useState<{title:string;summary:string;problem:string;workaround:string;solution:string;target:string} | null>(null);
  const [questions, setQuestions] = useState<QuestionDraft[]>(() => toQuestionDrafts(idea?.questions));
  const [access, setAccess] = useState<SolutionAccess>(idea?.solutionAccess ?? "public");
  const [story, setStory] = useState({problem: idea?.problem ?? "", workaround: idea?.workaround ?? "", solution: idea?.solution ?? ""});
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [pending, setPending] = useState(false);
  const createKey = useRef<string | null>(null);
  const editing = Boolean(idea);
  const ownsIdea = Boolean(user && idea && user.id === idea.authorId);
  const nextPath = editing ? `/ideas/${idea!.id}/edit` : "/ideas/new";
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  const draftWrites = useRef<Promise<void>>(Promise.resolve());
  const [content,setContent] = useState<RichDocument>(()=>idea?.richContent ? withRichImageIds(idea.richContent) : legacyRichContent(idea?.details,idea?.mediaPaths?.slice(1)));
  const [coverPath,setCoverPath] = useState<string|null>(()=>idea?.richContent ? idea.coverPath ?? null : idea?.coverPath ?? idea?.mediaPaths?.[0] ?? null);
  const [imageUrls,setImageUrls] = useState<Record<string,string>>(()=>idea?.mediaUrlsByPath ?? Object.fromEntries((idea?.mediaPaths ?? []).map((path,index)=>[path,idea?.mediaUrls?.[index] ?? ""])));
  const [uploading,setUploading] = useState(false);
  const [coverProgress,setCoverProgress] = useState<number|null>(null);
  const [coverFile,setCoverFile] = useState<File|null>(null);
  const [coverError,setCoverError] = useState("");
  const [dirty,setDirty] = useState(0);
  const [draftStatus,setDraftStatus] = useState("");
  const [savedDraft,setSavedDraft] = useState<EditorDraft|null>(null);
  const draftKey = idea?.id ?? "new";
  const localKey = user ? `proof-editor-v1:${user.id}:${draftKey}` : "";
  const capture = useCallback(()=>{
    if (!formRef.current) return null;
    const values = Object.fromEntries([...new FormData(formRef.current)].filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
    return {...values,content,cover_path:coverPath,media_paths:[...new Set([...richMediaPaths(content),...(coverPath ? [coverPath] : [])])],details:richPlainText(content).slice(0,8000),
      questions:fromQuestionDrafts(questions),solution_access:access};
  },[content,coverPath,questions,access]);
  useEffect(()=>{
    if (!localKey || loading || (editing && !ownsIdea)) return;
    let active=true;
    let local:EditorDraft|null=null;
    try { const raw=localStorage.getItem(localKey); if(raw)local=JSON.parse(raw); } catch { /* Server draft remains available. */ }
    fetch(`/api/ideas/editor-draft?key=${encodeURIComponent(draftKey)}`,{cache:"no-store"}).then(async response=>{
      if(!response.ok)throw Error();
      const result=await response.json();const remote=result.draft as EditorDraft|null;
      const latest=remote && (!local || remote.updatedAt>local.updatedAt) ? remote : local;
      if(active && latest?.payload)setSavedDraft(latest);
    }).catch(()=>{if(active && local)setSavedDraft(local);});
    return()=>{active=false;};
  },[localKey,loading,editing,ownsIdea,draftKey]);
  useEffect(()=>{
    if (!dirty || !localKey || loading || submitted.current || (editing && !ownsIdea)) return;
    const timer=window.setTimeout(async()=>{
      const payload=capture();if(!payload)return;
      const draft:EditorDraft={payload,baseRevision:idea?.revision ?? null,updatedAt:new Date().toISOString()};
      let localSaved=false;
      try {localStorage.setItem(localKey,JSON.stringify(draft));localSaved=true;}catch{ /* Quota or private mode. */ }
      setDraftStatus(localSaved ? "이 브라우저에 임시 저장했습니다. 계정에 저장 중…" : "계정에 임시 저장 중…");
      // Serialize writes so a slow older snapshot cannot overwrite newer input.
      draftWrites.current=draftWrites.current.catch(()=>{}).then(async()=>{
        if(submitted.current)return;
        try {
          const response=await fetch("/api/ideas/editor-draft",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:draftKey,payload,baseRevision:draft.baseRevision})});
          if(!response.ok)throw Error();
          setDraftStatus("내 계정에 자동 임시 저장했습니다. 공개된 내용은 바뀌지 않습니다.");
        }catch{setDraftStatus(localSaved ? "브라우저에만 임시 저장했습니다. 서버 연결을 확인해주세요." : "임시 저장하지 못했습니다. 페이지를 닫기 전 직접 저장해주세요.");}
      });
    },1500);
    return()=>window.clearTimeout(timer);
  },[dirty,localKey,loading,editing,ownsIdea,capture,draftKey,idea?.revision]);
  const currentPaths=[...new Set([...richMediaPaths(content),...(coverPath ? [coverPath] : [])])];
  const pathsKey=currentPaths.join(",");
  useEffect(()=>{
    if(!pathsKey || !user)return;
    let active=true;
    const refresh=async()=>{
      try {const query=new URLSearchParams();pathsKey.split(",").forEach(path=>query.append("path",path));
        const response=await fetch(`/api/ideas/media?${query}`,{cache:"no-store"});
        const result=await response.json();if(active && response.ok && result.urls)setImageUrls(previous=>({...previous,...result.urls}));
      }catch{ /* Existing previews remain visible. */ }
    };
    void refresh();const timer=window.setInterval(()=>void refresh(),90000);
    return()=>{active=false;window.clearInterval(timer);};
  },[pathsKey,user]);

  function readStory() {
    if(!formRef.current)return;
    const data=new FormData(formRef.current);
    setStory({problem:String(data.get("problem") ?? ""),workaround:String(data.get("workaround") ?? ""),solution:String(data.get("solution") ?? "")});
  }
  function restoreDraft() {
    if(!savedDraft?.payload || !formRef.current)return;
    const payload=savedDraft.payload;
    for(const [name,value] of Object.entries(payload)) {
      const input=formRef.current.elements.namedItem(name);
      if(typeof value==="string" && (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement))input.value=value;
    }
    const document=validateRichContent(payload.content);
    if(document.data)setContent(withRichImageIds(document.data));
    setCoverPath(typeof payload.cover_path==="string" ? payload.cover_path : null);
    setVisibility(payload.visibility==="draft" ? "draft" : "published");
    const restoredQuestions=validateQuestions(payload.questions ?? []);
    if(restoredQuestions.data)setQuestions(toQuestionDrafts(restoredQuestions.data));
    if(isSolutionAccess(payload.solution_access))setAccess(payload.solution_access);
    readStory();
    setSavedDraft(null);setDirty(count=>count+1);setDraftStatus("임시 저장본을 불러왔습니다. 저장하기 전 내용을 확인해주세요.");
  }
  async function uploadImage(file:File,onProgress:(percent:number)=>void):Promise<{path:string;url:string}> {
    if(file.size>4*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("JPEG·PNG·WebP, 파일당 4MB 이하만 사용할 수 있습니다.");
    return new Promise((resolve,reject)=>{
      const request=new XMLHttpRequest();request.open("POST","/api/ideas/media");request.setRequestHeader("Content-Type",file.type);
      request.timeout=90000;request.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));};
      request.onerror=()=>reject(Error("네트워크 연결을 확인하고 다시 시도해주세요."));request.ontimeout=()=>reject(Error("업로드 시간이 초과됐습니다. 다시 시도해주세요."));
      request.onload=()=>{
        try {const result=JSON.parse(request.responseText);if(request.status<200||request.status>=300||!result.path||!result.url)throw Error(result.error ?? "이미지를 저장하지 못했습니다.");
          setImageUrls(previous=>({...previous,[result.path]:result.url}));resolve(result);
        }catch(reason){reject(reason instanceof Error ? reason : Error("이미지 응답을 확인할 수 없습니다."));}
      };request.send(file);
    });
  }
  async function uploadCover(file:File) {
    setCoverFile(file);setCoverError("");setCoverProgress(0);
    try {if(currentPaths.length>=24 && !coverPath)throw Error("이미지는 대표 이미지와 본문을 합쳐 24개까지 저장할 수 있습니다.");
      const result=await uploadImage(file,setCoverProgress);setCoverPath(result.path);setCoverFile(null);setDirty(count=>count+1);
    }catch(reason){setCoverError(reason instanceof Error ? reason.message : "대표 이미지를 업로드하지 못했습니다.");}
    finally{setCoverProgress(null);}
  }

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
      details: richPlainText(content).slice(0,8000),
      content,
      cover_path:coverPath,
      media_paths:currentPaths,
      evidence_url: String(form.get("evidence_url") ?? ""),
      workaround: String(form.get("workaround") ?? ""),
      questions: fromQuestionDrafts(questions),
      solution_access: access,
    };
    const validation = validateIdeaInput(candidate);
    if (validation.error) {
      setError(validation.error);
      return;
    }
    setSubmitting(true);
    submitted.current=true;
    try {
      await draftWrites.current;
      const response = await fetch(
        editing ? `/api/ideas/${idea!.id}` : "/api/ideas",
        {
          method: editing ? "PATCH" : "POST",
          headers: {"Content-Type":"application/json", ...(editing ? {} : {"Idempotency-Key":createKey.current ??= crypto.randomUUID()})},
          credentials: "same-origin",
          body: JSON.stringify({...validation.data,...(editing ? {
            revision:idea?.revision ?? 1, changeKind:String(form.get("changeKind")), reason:String(form.get("reason")),
          } : {})}),
        },
      );
      const result = await responseBody(response);
      if (!response.ok || !result.idea) {
        throw new Error(result.error || "아이디어를 저장할 수 없습니다.");
      }
      submitted.current=true;
      try{localStorage.removeItem(localKey);}catch{}
      await fetch(`/api/ideas/editor-draft?key=${encodeURIComponent(draftKey)}`,{method:"DELETE"}).catch(()=>null);
      if (result.pending) {
        setPending(true);
        return;
      }
      await reload();
      router.push(`/ideas/${result.idea.id}`);
      router.refresh();
    } catch (reason) {
      submitted.current=false;
      setDirty(count=>count+1);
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
    <div className="form-wrap backend-shell stitch-idea-writer">
      <header className="stitch-writer-header">
        <Link className="stitch-writer-back" href={editing ? `/ideas/${idea!.id}` : "/ideas"}>
          <ArrowLeft /> IDEAS로 돌아가기
        </Link>
        <div>
          <b>{editing ? "아이디어 수정" : "새 아이디어 등록"}</b>
          <span>{draftStatus || "작성 중"}</span>
        </div>
        <span className="stitch-writer-owner">{user.displayName}</span>
      </header>
      <nav className="stitch-writer-steps" aria-label="등록 단계">
        <a href="#idea-basics-heading"><span>STEP 01</span><b>기본 정보</b></a>
        <a href="#idea-story-heading"><span>STEP 02</span><b>장면 · 대안 · 방법 · 질문</b></a>
        <a href="#idea-publish-heading"><span>STEP 03</span><b>공개 설정</b></a>
      </nav>
      {savedDraft && <aside className="panel info-note"><p>자동 임시 저장본이 있습니다. {savedDraft.baseRevision && savedDraft.baseRevision!==idea?.revision ? "최신 공개본과 다른 수정 번호입니다. 불러온 뒤 내용을 비교해주세요." : "직접 불러오기 전에는 현재 본문을 바꾸지 않습니다."}</p><Button type="button" variant="outline" onClick={restoreDraft}>임시 저장본 불러오기</Button></aside>}
      <p role="status" className="info-note">{draftStatus || "작성 중인 내용은 내 계정에 자동 임시 저장됩니다. 공개하려면 저장 버튼을 눌러주세요."}</p>
      <form ref={formRef} className="form database-idea-form stitch-writer-form" onSubmit={submit} onChange={()=>{setDirty(count=>count+1);readStory();}} aria-busy={submitting || deleting}>
        <div className="database-owner-note">
          <ShieldCheck />
          <span>
            작성자 <b>{user.displayName}</b> · 작성자 ID는 서버가 설정합니다.
          </span>
        </div>
        <section className="database-form-section" aria-labelledby="idea-basics-heading">
          <div className="database-section-heading">
            <span>01</span><div><h1 id="idea-basics-heading">어떤 아이디어를 세상에 꺼내놓으시겠어요?</h1><p>커뮤니티가 한눈에 이해할 수 있는 제목과 카테고리를 선택해 주세요.</p></div>
          </div>
          <div className="database-field-grid">
            <label>
              아이디어 제목
              <input aria-label="아이디어 이름" name="title" required minLength={5} maxLength={80} defaultValue={idea?.title} placeholder="아이디어를 설명하는 명확한 이름" />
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
          <section className="stitch-cover-picker" aria-label="대표 이미지 설정"><div><h3>대표 이미지 <small>16:9 권장</small></h3><p>목록과 상세 상단에 표시합니다. 변경해도 본문의 이미지는 유지됩니다.</p></div>
            {coverPath && imageUrls[coverPath] ? <Image src={imageUrls[coverPath]} alt="대표 이미지 미리보기" width={600} height={360} unoptimized/> : <div className="stitch-cover-empty" aria-hidden="true">이미지 미리보기</div>}
            <label className="stitch-cover-upload">대표 이미지 선택<input type="file" accept="image/jpeg,image/png,image/webp" disabled={coverProgress!==null} onChange={event=>{const file=event.target.files?.[0];if(file)void uploadCover(file);event.target.value="";}}/></label>
            {coverPath && <Button type="button" variant="outline" onClick={()=>{setCoverPath(null);setDirty(count=>count+1);}}>대표 이미지 해제</Button>}
            {richMediaPaths(content).length>0 && <label>본문 이미지에서 대표 선택<select value={coverPath ?? ""} onChange={event=>{setCoverPath(event.target.value || null);setDirty(count=>count+1);}}><option value="">별도 대표 이미지 또는 없음</option>{richMediaPaths(content).map((path,index)=><option key={path} value={path}>본문 이미지 {index+1}</option>)}</select></label>}
            {coverProgress!==null && <p role="status">대표 이미지 업로드 {coverProgress}%</p>}
            {coverError && <p role="alert">{coverError} {coverFile && <Button type="button" variant="outline" onClick={()=>void uploadCover(coverFile)}>대표 이미지 다시 업로드</Button>}</p>}
            <small>대표·본문을 합쳐 {currentPaths.length}/24개 · 파일당 4MB · JPEG, PNG, WebP</small>
          </section>
        </section>

        <section className="database-form-section" aria-labelledby="idea-story-heading">
          <div className="database-section-heading">
            <span>02</span><div><h2 id="idea-story-heading">생각의 순서대로 적어 보세요</h2><p>장면을 떠올리고, 사람들이 지금 어떻게 버티는지 보고, 내 방법을 적은 다음, 확인하고 싶은 것을 질문으로 남겨요.</p></div>
          </div>
          <div className="idea-story-layout">
            <div className="idea-story-fields">
              <label>
                <span className="idea-story-step">1</span><span>이 문제를 마지막으로 겪은 장면</span>
                <small>누가, 언제, 어디서 불편했는지 한 장면만 떠올려 보세요.</small>
                <textarea name="problem" required minLength={15} maxLength={8000} defaultValue={idea?.problem} placeholder="지난주 출장 다녀왔더니 몬스테라 잎이 다 처져 있었어요. 달력 알림은 출장 중이라 무시했고요." />
              </label>
              <label>
                <span className="idea-story-step">2</span><span>지금은 어떻게 버티고 있나요 <em>선택</em></span>
                <small>사람들이 지금 쓰는 방법과, 그게 왜 부족한지 적어 주세요.</small>
                <textarea name="workaround" maxLength={2000} defaultValue={idea?.workaround} placeholder="달력 알림, 손가락으로 흙 찔러보기. 알림은 식물 상태와 상관없이 울려서 결국 꺼요." />
              </label>
              <label>
                <span className="idea-story-step">3</span><span>내가 생각한 방법</span>
                <small>완성된 제품이 아니어도 괜찮아요. 공개 범위는 아래 공개 설정에서 고를 수 있어요.</small>
                <textarea name="solution" required minLength={15} maxLength={8000} defaultValue={idea?.solution} placeholder="지금 쓰는 화분 아래 두는 받침. 흙이 마르면 불빛으로 알려줘요." />
              </label>
              <div className="idea-story-question-step">
                <span className="idea-story-step">4</span>
                <QuestionsEditor value={questions} onChange={next => {setQuestions(next);setDirty(count=>count+1);}} />
              </div>
            </div>
            <WritingCheck snapshot={{...story, questions: fromQuestionDrafts(questions)}} />
          </div>
          <div className="stitch-writer-rich"><h3>자유 상세 설명</h3><p>글과 이미지를 원하는 순서로 배치하세요. 상세페이지의 본문과 같은 너비와 서식으로 편집합니다.</p>
            <IdeaRichEditor value={content} onChange={document=>{setContent(document);setDirty(count=>count+1);}} imageUrls={imageUrls} uploadImage={uploadImage} onBusyChange={setUploading}/>
          </div>
          <label>참고 자료 및 증빙 링크<input type="url" name="evidence_url" maxLength={500} defaultValue={idea?.evidenceUrl} placeholder="https://" /></label>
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
          <SolutionAccessPicker value={access} onChange={next => {setAccess(next);setDirty(count=>count+1);}} />
          <PublishGuide />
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
              problem:String(data.get("problem") ?? ""),workaround:String(data.get("workaround") ?? ""),solution:String(data.get("solution") ?? ""),target:String(data.get("target_audience") ?? "")});
          }}>작성 중 미리보기</Button>
          <Button type="submit" disabled={submitting || deleting || uploading || coverProgress!==null || pending}>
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
        <dl className="editorial-story"><dt>이런 장면에서 불편해요</dt><dd>{preview.problem}</dd>{preview.workaround.trim() && <><dt>지금은 이렇게 버텨요</dt><dd>{preview.workaround}</dd></>}<dt>이렇게 풀어보려 해요</dt><dd>{preview.solution}</dd><dt>대상 사용자</dt><dd>{preview.target}</dd></dl>
        {fromQuestionDrafts(questions).length>0 && <><h3>창작자가 묻고 싶은 것</h3><ol>{fromQuestionDrafts(questions).map((question,n)=><li key={n}>{question.text}{question.options.length>0 && ` · ${question.options.join(" / ")}`}</li>)}</ol></>}
        {coverPath && imageUrls[coverPath] && <Image src={imageUrls[coverPath]} alt="대표 이미지" width={900} height={600} unoptimized/>}
        <RichIdeaContent content={content} imageUrls={imageUrls}/>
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
        {history && (history.length ? <ol>{history.map(item => <li key={item.revision}>변경 {item.revision} · 버전 {item.version} · {item.decision==="pending" ? "운영자 심사 대기" : item.decision==="rejected" ? "반려" : "반영"} · {item.reason}{item.decision_note ? ` · 운영자: ${item.decision_note}` : ""} · {item.created_at.slice(0,10)}</li>)}</ol> : <p>등록 이후 변경 이력이 없습니다.</p>)}
      </section>}
    </div>
  );
}
