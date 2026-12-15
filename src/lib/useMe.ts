"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { usePolling } from "./client";

export interface Me {
  code: string;
  cls: string;
  className: string;
  pair: string;
  pairMembers: string[];
  activeLesson: number;
}

/**
 * 로그인한 학생 정보. 로그인하지 않았으면 첫 화면으로 보낸다.
 * 차시 화면에 있는 동안 교사가 다른 차시를 열면, 학생 화면도 그 차시로 따라간다.
 */
export function useMe(intervalMs = 10000) {
  const router = useRouter();
  const pathname = usePathname();
  const q = usePolling<Me>("/api/me", intervalMs);
  const firstLesson = useRef<number | null>(null);
  useEffect(() => {
    if (q.error?.status === 401) router.replace("/");
  }, [q.error, router]);
  const active = q.data?.activeLesson;
  useEffect(() => {
    if (active === undefined) return;
    if (firstLesson.current === null) {
      firstLesson.current = active;
      return;
    }
    if (active !== firstLesson.current && /^\/lesson\/\d/.test(pathname ?? "")) {
      firstLesson.current = active;
      router.replace("/lesson");
    }
  }, [active, pathname, router]);
  return q;
}
