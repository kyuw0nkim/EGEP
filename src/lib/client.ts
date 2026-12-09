"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** JSON API 호출. 실패하면 서버가 준 한국어 메시지로 Error를 던진다. */
export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || "요청을 처리하지 못했습니다.") as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

/** 주기적으로 다시 불러오는 조회 훅 */
export function usePolling<T>(path: string, intervalMs = 5000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<(Error & { status?: number }) | null>(null);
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
    const t = setInterval(reload, intervalMs);
    return () => clearInterval(t);
  }, [reload, intervalMs]);
  return { data, setData, error, reload };
}

/** 입력이 멈춘 뒤 자동 저장. flush()는 기다리지 않고 바로 저장한다. */
export function useAutosave(save: (value: string) => Promise<void>, delay = 900) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "saved" | "error">("idle");
  const saveRef = useRef(save);
  saveRef.current = save;
  const run = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const value = pending.current;
    if (value === null) return;
    pending.current = null;
    try {
      await saveRef.current(value);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }, []);
  const schedule = useCallback(
    (value: string) => {
      setStatus("pending");
      pending.current = value;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(run, delay);
    },
    [delay, run],
  );
  useEffect(
    () => () => {
      // 화면을 떠날 때 남은 입력을 저장한다.
      if (pending.current !== null) void run();
    },
    [run],
  );
  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    setStatus("idle");
  }, []);
  return { schedule, flush: run, cancel, status };
}

export function saveLabel(status: "idle" | "pending" | "saved" | "error") {
  return { idle: "", pending: "저장 중…", saved: "자동 저장됨", error: "저장하지 못했습니다" }[status];
}

export function fmtTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
