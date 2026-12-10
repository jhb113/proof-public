"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  AuthUser,
  DatabaseIdea,
  SessionResponse,
} from "@/lib/ideas/types";
import "./backend.css";
import { usePathname } from "next/navigation";
import { databaseIdeaId } from "@/lib/ideas/types";

type BackendValue = {
  configured: boolean;
  loading: boolean;
  error: string;
  user: AuthUser | null;
  ideas: DatabaseIdea[];
  recentReviewIds: string[] | null;
  /** Ideas the signed-in user has reviewed (null when unknown). */
  reviewedIdeaIds: string[] | null;
  reload: () => Promise<void>;
};

const defaultValue: BackendValue = {
  configured: false,
  loading: true,
  error: "",
  user: null,
  ideas: [],
  recentReviewIds: null,
  reviewedIdeaIds: null,
  reload: async () => {},
};

const IdeaBackendContext = createContext<BackendValue>(defaultValue);

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as T | null;
  if (!body || !response.ok) {
    const message =
      body && typeof body === "object" && "error" in body
        ? String((body as { error?: unknown }).error ?? "")
        : "";
    throw new Error(message || "서버 응답을 확인할 수 없습니다.");
  }
  return body;
}

export function IdeaBackendProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<BackendValue, "reload">>({
    configured: false,
    loading: true,
    error: "",
    user: null,
    ideas: [],
    recentReviewIds: null,
  reviewedIdeaIds: null,
  });
  const generation = useRef(0);
  const path = usePathname();

  const reload = useCallback(async () => {
    const current = ++generation.current;
    setState((previous) => ({ ...previous, loading: true, error: "", user: null, ideas: [], recentReviewIds: null, reviewedIdeaIds: null }));

    try {
      const [sessionResponse, ideasResponse] = await Promise.all([
        fetch("/api/auth/session", {
          cache: "no-store",
          credentials: "same-origin",
        }),
        fetch("/api/ideas", {
          cache: "no-store",
          credentials: "same-origin",
        }),
      ]);
      const session = await readJson<SessionResponse>(sessionResponse);
      const ideas = await readJson<{
        configured: boolean;
        ideas: DatabaseIdea[];
        recentReviewIds?: string[] | null;
        reviewedIdeaIds?: string[] | null;
        error?: string;
      }>(ideasResponse);
      const currentPath = window.location.pathname;
      const detailId = currentPath.startsWith("/ideas/") ? currentPath.split("/")[2] : "";
      if (session.configured && databaseIdeaId(detailId) && !ideas.ideas.some(i => i.id === detailId)) {
        const response = await fetch(`/api/ideas/${detailId}`, {cache:"no-store",credentials:"same-origin"});
        if (response.ok) { const detail = await readJson<{idea:DatabaseIdea}>(response); ideas.ideas.push(detail.idea); }
        else if (response.status !== 404) throw new Error("아이디어 상세를 불러올 수 없습니다.");
      }
      if (current !== generation.current) return;
      setState({
        configured: session.configured && ideas.configured,
        loading: false,
        error: session.error || ideas.error || "",
        user: session.user,
        ideas: ideas.ideas,
        recentReviewIds: ideas.recentReviewIds ?? null,
        reviewedIdeaIds: ideas.reviewedIdeaIds ?? null,
      });
    } catch (error) {
      if (current !== generation.current) return;
      setState((previous) => ({
        ...previous,
        configured: false,
        loading: false,
        error:
          error instanceof Error
            ? error.message
            : "서버 연결을 확인할 수 없습니다.",
        user: null,
        ideas: [],
        recentReviewIds: null,
  reviewedIdeaIds: null,
      }));
    }
  }, []);

  useEffect(() => {
    void reload();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      generation.current += 1;
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [reload]);

  useEffect(() => {
    const id = path.startsWith("/ideas/") ? path.split("/")[2] : "";
    if (!state.configured || state.loading || !databaseIdeaId(id) || state.ideas.some(i => i.id === id)) return;
    let active = true;
    const current = generation.current;
    void fetch(`/api/ideas/${id}`, {cache:"no-store",credentials:"same-origin"}).then(async response => {
      if (response.status === 404) return;
      if (!response.ok) throw new Error("아이디어 상세를 불러올 수 없습니다. 서버 연결과 조회 권한을 확인해주세요.");
      const detail = await readJson<{idea:DatabaseIdea}>(response);
      if (active && current === generation.current) setState(previous => ({...previous,ideas:[...previous.ideas.filter(i => i.id !== id),detail.idea],error:""}));
    }).catch(reason => {
      if (active && current === generation.current) setState(previous => ({...previous,error:reason instanceof Error ? reason.message : "아이디어 상세 서버에 연결할 수 없습니다."}));
    });
    return () => {active=false;};
  },[path,state.configured,state.loading,state.ideas]);

  const value = useMemo(
    () => ({ ...state, reload }),
    [reload, state],
  );

  return (
    <IdeaBackendContext.Provider value={value}>
      {children}
    </IdeaBackendContext.Provider>
  );
}

export function useIdeaBackend() {
  return useContext(IdeaBackendContext);
}
