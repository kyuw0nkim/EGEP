"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** JSON API 호출. 실패하면 서버가 준 한국어 메시지로 Error를 던진다. */
export async function api<T = unknown>(path: string, body?: unknown, onText?: (value:string)=>void): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json", ...(onText ? {accept:"application/x-ndjson"} : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    const err = new Error("서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.") as Error & { status?: number };
    err.status = 0;
    throw err;
  }
  if (res.body && res.headers.get("content-type")?.includes("application/x-ndjson")) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let text = "";
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) throw new Error("답변 수신이 끊겼습니다. 대화 기록을 확인해 주세요.");
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const frame = JSON.parse(line);
          if (frame.error) throw new Error(frame.error);
          if ("done" in frame) return frame.done as T;
          if (frame.delta) {
            text += frame.delta;
            onText?.(text);
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { error, detail } = data as { error?: string; detail?: string };
    const err = new Error(error || `서버에서 요청을 처리하지 못했습니다 (오류 ${res.status}). 잠시 후 다시 시도해 주세요.`) as Error & {
      status?: number;
      detail?: string;
    };
    err.status = res.status;
    err.detail = detail;
    throw err;
  }
  return data as T;
}

/** 주기적으로 다시 불러오는 조회 훅 */
export function usePolling<T>(path: string, intervalMs = 5000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<(Error & { status?: number; detail?: string }) | null>(null);
  const reload = useCallback(async () => {
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, [path]);
  useEffect(() => {
    reload();
    if (!intervalMs) return;
    // 탭이 숨겨져 있으면 묻지 않는다(저장소 호출 수 절약). 다시 보이면 바로 새로 불러온다.
    const t = setInterval(() => {
      if (!document.hidden) reload();
    }, intervalMs);
    const onVisible = () => {
      if (!document.hidden) reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload, intervalMs]);
  return { data, setData, error, reload };
}

/**
 * 입력이 멈춘 뒤 자동 저장.
 * - 칸(key)마다 마지막 값을 따로 들고 있어서, 칸을 옮겨 다녀도 값이 다른 칸에 저장되지 않는다.
 * - 저장은 한 번에 하나씩 차례로 보낸다(오래된 값이 나중에 도착해 덮어쓰는 일 방지).
 * - 실패하면 값을 버리지 않고 5초 뒤 다시 시도한다.
 * flush()는 기다리지 않고 바로 저장한다.
 */
export function useAutosave(save: (value: string, key: string) => Promise<void>, delay = 900) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(new Map<string, string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  // cancel()을 부를 때마다 올라간다. 취소 전에 시작된 저장이 뒤늦게 실패해도 되살리지 않기 위해 쓴다.
  const generation = useRef(0);
  const [status, setStatus] = useState<"idle" | "pending" | "saved" | "error">("idle");
  const saveRef = useRef(save);
  saveRef.current = save;

  const run = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const batch = Array.from(pending.current.entries());
    if (batch.length === 0) return queue.current;
    pending.current = new Map();
    const gen = generation.current;
    queue.current = queue.current.then(async () => {
      let failed = false;
      for (const [key, value] of batch) {
        if (gen !== generation.current) return; // 취소됨(예: 제출함): 오래된 글을 다시 보내지 않는다.
        try {
          await saveRef.current(value, key);
        } catch {
          if (gen !== generation.current) return;
          failed = true;
          // 그 사이 더 새로운 입력이 없을 때만 되돌려 놓는다.
          if (!pending.current.has(key)) pending.current.set(key, value);
        }
      }
      if (gen !== generation.current) return;
      if (failed) {
        setStatus("error");
        if (!timer.current) timer.current = setTimeout(() => void run(), 5000);
      } else {
        setStatus(pending.current.size > 0 ? "pending" : "saved");
      }
    });
    return queue.current;
  }, []);

  const schedule = useCallback(
    (value: string, key = "") => {
      setStatus("pending");
      pending.current.set(key, value);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), delay);
    },
    [delay, run],
  );

  useEffect(
    () => () => {
      // 화면을 떠날 때 남은 입력을 저장한다.
      if (pending.current.size > 0) void run();
    },
    [run],
  );

  const cancel = useCallback(() => {
    generation.current++;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = new Map();
    setStatus("idle");
  }, []);

  return { schedule, flush: run, retry: run, cancel, status };
}

export type SaveStatus = "idle" | "pending" | "saved" | "error";

export function saveLabel(status: SaveStatus) {
  return { idle: "", pending: "저장 중…", saved: "자동 저장됨", error: "저장하지 못했습니다. 다시 시도하는 중…" }[status];
}

/** 아직 저장되지 않은 글이 있을 때 창을 닫거나 새로고침하면 브라우저가 한 번 물어본다. */
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [active]);
}

/** 브라우저의 인터넷 연결 상태 */
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** 탭 제목을 화면에 맞게 바꾼다. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} - History Lab` : "History Lab";
  }, [title]);
}

/** 한글 입력 중(조합 중)이 아닐 때만 Ctrl/⌘+Enter를 감지한다. */
export function isSubmitShortcut(e: React.KeyboardEvent) {
  return e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && e.keyCode !== 229;
}

/** 클립보드에 복사. http 주소(교실 내부망 등)에서는 clipboard API가 없을 수 있어 대체 방법도 쓴다. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 아래 대체 방법으로 */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function fmtTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
