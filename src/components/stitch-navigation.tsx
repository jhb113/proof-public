import Link from "next/link";
import { useEffect, useRef } from "react";
import { Asterisk, Gift, HandHeart, Handshake, Lightbulb, Menu, Rocket, Search, Store, UserRound, X } from "lucide-react";
import { StitchAvatar } from "@/components/stitch-ui";
import type { AuthUser } from "@/lib/ideas/types";
import { areas, formatRep, terms } from "@/lib/terms";

const coreDestinations = [
  {...areas.ideas, icon:Lightbulb},
  {...areas.funding, icon:HandHeart},
  {...areas.marketplace, icon:Store},
  {...areas.investors, icon:Handshake},
  {...areas.rewards, icon:Gift},
] as const;
const extendedDestinations = coreDestinations;

type NavigationProps = {
  path: string;
  user: AuthUser | null | undefined;
  loading: boolean;
  rep?: number;
  profileHref: string;
  menuOpen: boolean;
  detail: boolean;
  signingOut: boolean;
  ideaSearch?: {query: string; onQuery: (query: string) => void};
  onNavigate: () => void;
  onToggleMenu: () => void;
  onLogout: () => void;
  extended?: boolean;
};

export function StitchNavigation({path, user, loading, rep, profileHref, menuOpen, detail, signingOut, ideaSearch, onNavigate, onToggleMenu, onLogout, extended = false}: NavigationProps) {
  const destinations = extended ? extendedDestinations : coreDestinations;
  const active = (href: string) => path === href || path.startsWith(href + "/") || (path === "/" && href === "/ideas");
  const editingIdea = path === "/ideas/new" || /^\/ideas\/[^/]+\/edit$/.test(path);
  const navigation = useRef<HTMLElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (menuOpen) navigation.current?.querySelector("a")?.focus();
  }, [menuOpen]);

  return <>
    <header className={`stitch-header${detail ? " stitch-header-detail" : ""}${editingIdea ? " stitch-header-editor" : ""}`}>
      <div className="stitch-header-inner">
        <div className="stitch-header-left">
          <Link href="/" className="stitch-brand" onClick={onNavigate}>proof<Asterisk aria-hidden="true" size={21} strokeWidth={2.7} /></Link>
          <nav ref={navigation} id="proof-navigation" className="stitch-desktop-nav" aria-label="주 메뉴" data-open={menuOpen} onKeyDown={event => {
            if (menuOpen && event.key === "Escape") {
              onToggleMenu();
              menuToggle.current?.focus();
            }
          }}>
            {destinations.map(item => <Link key={item.href} href={item.href}
              aria-current={active(item.href) ? "location" : undefined} onClick={onNavigate}>{item.label}</Link>)}
            <Link href={areas.guide.href} aria-current={active(areas.guide.href) ? "location" : undefined} onClick={onNavigate}>
              {areas.guide.label}
            </Link>
            <Link href={profileHref} aria-current={active("/profile") ? "location" : undefined} onClick={onNavigate}>
              {profileHref === "/profile/me" ? "내 프로필" : "평가자"}
            </Link>
          </nav>
        </div>
        <div className="stitch-header-actions">
          <form action="/ideas" className="stitch-header-search" role="search" aria-label="전체 아이디어 검색"
            data-idea-search={ideaSearch ? true : undefined} onSubmit={ideaSearch ? event => event.preventDefault() : undefined}>
            <Search aria-hidden="true" size={17} />
            <input aria-label={ideaSearch ? "아이디어 검색" : "전체 아이디어 검색어"} name="q" type={ideaSearch ? "text" : "search"}
              placeholder="메이커 또는 아이디어 찾기" value={ideaSearch?.query}
              onChange={ideaSearch ? event => ideaSearch.onQuery(event.target.value) : undefined} />
          </form>
          {!loading && (user ?
            <>
              <Link href="/dashboard" aria-label="내 대시보드" className="stitch-account" data-reward-target onClick={onNavigate}>
                <StitchAvatar name={user.displayName} />
                {typeof rep === "number" ? <span className="stitch-header-rep">{terms.rep} {formatRep(rep)}</span> : <span>내 활동</span>}
              </Link>
              <button type="button" className="stitch-auth" disabled={signingOut} onClick={onLogout}>
                {signingOut ? "처리 중" : "로그아웃"}
              </button>
            </> :
            <Link href="/auth/login" className="stitch-auth" onClick={onNavigate}>로그인</Link>)}
          <Link href="/ideas/new" aria-label="아이디어 올리기" className="stitch-button" data-tone="primary" data-shape="pill" onClick={onNavigate}>
            <Rocket aria-hidden="true" size={16} />
            <span className="stitch-create-long">아이디어 올리기</span><span className="stitch-create-short">올리기</span>
          </Link>
          <button ref={menuToggle} type="button" className="stitch-mobile-menu" aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"}
            aria-expanded={menuOpen} aria-controls="proof-navigation" onClick={onToggleMenu}>
            {menuOpen ? <X aria-hidden="true" size={19} /> : <Menu aria-hidden="true" size={19} />}
          </button>
        </div>
      </div>
    </header>
    {!editingIdea && <nav className="stitch-bottom-nav" aria-label="하단 메뉴">
      {destinations.map(({href, short, icon:Icon}) => <Link key={href} href={href} data-reward-target={href === "/rewards" || undefined}
        aria-current={active(href) ? "location" : undefined} onClick={onNavigate}>
        <Icon aria-hidden="true" size={19} /><span>{short}</span>
      </Link>)}
      <Link href="/dashboard" aria-current={active("/dashboard") ? "location" : undefined} onClick={onNavigate}>
        <UserRound aria-hidden="true" size={19} /><span>내 활동</span>
      </Link>
    </nav>}
  </>;
}
