"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { usePolling } from "./client";

export interface Me {
  code: string;
  cls: string;
  className: string;
  pair: string;
  pairMembers: string[];
  team: string;
  activeLesson: number;
}

/** 로그인한 학생 정보. 로그인하지 않았으면 첫 화면으로 보낸다. */
export function useMe(intervalMs = 10000) {
  const router = useRouter();
  const q = usePolling<Me>("/api/me", intervalMs);
  useEffect(() => {
    if (q.error?.status === 401) router.replace("/");
  }, [q.error, router]);
  return q;
}
