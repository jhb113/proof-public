"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { RewardLedgerPanel } from "@/components/reward-ledger-panel";
import type { RewardSummary, RewardTier } from "@/lib/rewards";
import "./stitch-account.css";

type ProfileData = {profile:{id:string; name:string; bio:string; workLabel?:string|null; avatar?:string; isPublic:boolean; reputationTier:RewardTier|null};
  ideas:{id:string;title:string}[]; reviews:{id:string;idea_id:string;good:string}[];
  owner:boolean; email?:string; confirmed?:boolean; deletion?:{status:string;requested_at:string} | null; rewards?:RewardSummary|null};

export function AccountProfile({id}:{id:string}) {
  const [data,setData]=useState<ProfileData|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    void fetch("/api/profile/"+encodeURIComponent(id),{signal:abort.signal,cache:"no-store"})
      .then(async r=>{const body=await r.json();if(!r.ok) throw new Error(body.error); if(!abort.signal.aborted) setData(body);})
      .catch(e=>{if(!abort.signal.aborted) setError(e instanceof Error ? e.message : "프로필을 불러오지 못했습니다.");});
    return ()=>abort.abort();
  },[id,revision]);

  async function send(path:string, init:RequestInit, message:string) {
    setBusy(true);setError("");setNotice("");
    try {
      const response=await fetch(path,init);
      const result=await response.json();
      if (!response.ok) throw new Error(result.error ?? "요청을 처리하지 못했습니다.");
      setNotice(message);setRevision(value=>value+1);
    } catch(e){setError(e instanceof Error ? e.message : "요청에 실패했습니다.");}
    finally{setBusy(false);}
  }
  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    void send("/api/profile/me",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:form.get("name"),bio:form.get("bio"),workLabel:String(form.get("workLabel") ?? "").trim() || null,isPublic:form.has("isPublic")})},"프로필을 저장했습니다.");
  }
  if (!data) return <section className="backend-shell panel backend-state stitch-profile-state"><h1>평가자 프로필</h1>{error ? <p role="alert">{error}</p>:<p role="status">프로필을 불러오는 중입니다.</p>}{id==="me" && error && <Link href="/auth/login?next=%2Fprofile%2Fme">로그인</Link>}</section>;
  return <div className="backend-shell stitch-account-page">
    <header className="backend-heading stitch-profile-hero">
      <div className="stitch-profile-avatar">
        {data.profile.avatar ? <Image src={data.profile.avatar} alt={`${data.profile.name} 프로필 이미지`} width={96} height={96} unoptimized /> : <span aria-hidden="true">{data.profile.name.slice(0,1)}</span>}
      </div>
      <div className="stitch-profile-copy">
        <span className="stitch-profile-kicker">COMMUNITY PROFILE</span>
        <h1>{data.profile.name}</h1>{data.profile.workLabel && <span className="stitch-profile-work" title="본인이 직접 적은 현업이에요.">현업 · {data.profile.workLabel}</span>}<p>{data.profile.bio || "아이디어와 평가 활동을 통해 커뮤니티에 참여하고 있습니다."}</p>
        {!data.owner && data.profile.reputationTier && <span className="stitch-profile-tier">평가자 등급 · {data.profile.reputationTier}</span>}
      </div>
    </header>
    {data.owner && <RewardLedgerPanel rewards={data.rewards} />}
    {data.owner && <div className="panel form stitch-profile-settings">
      <div className="stitch-section-heading"><div><span>ACCOUNT SETTINGS</span><h2>프로필 수정</h2></div><p>계정 이메일 · {data.email}<br />{data.confirmed ? "이메일 인증 완료" : "이메일 인증 대기"}</p></div>
      <form className="form" key={revision} onSubmit={save}>
        <label>닉네임<input name="name" required minLength={2} maxLength={50} defaultValue={data.profile.name} /><small>닉네임은 30일에 한 번 변경할 수 있습니다.</small></label>
        <label>자기소개<textarea name="bio" maxLength={500} defaultValue={data.profile.bio} /></label>
        <label>현업 소개 <em>선택</em><input name="workLabel" minLength={2} maxLength={30} defaultValue={data.profile.workLabel ?? ""} placeholder="예: 카페 운영 6년, 제조업 품질관리" />
          <small>지금 하는 일을 적으면 평가 옆에 &lsquo;현업&rsquo; 표시가 붙어요. 직접 적은 내용이라 확인된 경력은 아니에요. 프로필을 공개했을 때만 보여요.</small></label>
        <label className="check-label"><input name="isPublic" type="checkbox" defaultChecked={data.profile.isPublic} />공개 프로필</label>
        <Button type="submit" disabled={busy || !data.confirmed}>프로필 저장</Button>
      </form>
      <label>프로필 이미지<input type="file" disabled={busy || !data.confirmed} accept="image/jpeg,image/png,image/webp" onChange={event=>{
        const file=event.currentTarget.files?.[0];
        if(file) void send("/api/profile/avatar",{method:"POST",headers:{"Content-Type":file.type},body:file},"프로필 이미지를 저장했습니다.");
      }} /><small>JPEG, PNG, WebP · 최대 2MB</small></label>
      <details><summary>계정 탈퇴 요청</summary>
        <p>연결된 IDEA와 다른 회원의 평가를 확인할 때까지 요청을 보류합니다.</p>
        {data.deletion?.status==="pending" ? <p>탈퇴 요청 접수 · {data.deletion.requested_at.slice(0,10)}</p> :
          <form className="form" onSubmit={event=>{
            event.preventDefault();
            const form=event.currentTarget;
            const password=new FormData(form).get("password");
            form.reset();
            void send("/api/profile/deletion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})},"탈퇴 요청을 접수했습니다.");
          }}><label>현재 비밀번호<input name="password" type="password" required autoComplete="current-password" /></label>
          <Button type="submit" variant="outline" disabled={busy || !data.confirmed}>본인 확인 후 탈퇴 요청</Button></form>}
      </details>
      {error && <p role="alert" className="backend-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>}
    <div className="stitch-profile-activity">
      <section className="panel" aria-label="공개 아이디어"><div className="stitch-section-heading"><div><span>CREATED</span><h2>공개 아이디어</h2></div><b>{data.ideas.length}</b></div>
        {data.ideas.length ? data.ideas.map(idea=><Link key={idea.id} className="activity-row" href={"/ideas/db-"+idea.id}>{idea.title}</Link>):<p className="stitch-empty-copy">아직 공개한 아이디어가 없습니다.</p>}
      </section>
      <section className="panel" aria-label="공개 평가"><div className="stitch-section-heading"><div><span>EVALUATED</span><h2>공개 평가</h2></div><b>{data.reviews.length}</b></div>
        {data.reviews.length ? data.reviews.map(review=><Link key={review.id} className="activity-row" href={"/ideas/db-"+review.idea_id}>{review.good}</Link>):<p className="stitch-empty-copy">아직 공개된 평가가 없습니다.</p>}
      </section>
    </div>
  </div>;
}
