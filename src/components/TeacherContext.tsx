"use client";

import { createContext, useCallback, useContext } from "react";
import { useConfirm, useToast } from "@/components/Feedback";
import { teacherUpdate } from "@/lib/teacherApi";
import type { AiInfo } from "@/lib/ai";
import type { AiStatus, ClassRoom, ClassSettings, DB, LessonNo, Settings } from "@/lib/types";

/** 교사 화면은 한 번에 한 반을 본다. 학생, 조, 기록은 고른 반의 것만 들어 있다. */
export type TeacherState = Omit<DB, "events" | "settings" | "classes" | "classSettings" | "version" | "aiStatus"> & {
  cls: string;
  classes: (ClassRoom & { activeLesson: LessonNo; students: number })[];
  settings: Settings & ClassSettings;
  eventCount: number;
  aiMode: "claude" | "gemini" | "mock";
  aiInfo: AiInfo;
  aiStatus: AiStatus | null;
};

export const TeacherCtx = createContext<{ state: TeacherState; reload: () => Promise<void> } | null>(null);

export function useTeacher() {
  const ctx = useContext(TeacherCtx);
  if (!ctx) throw new Error("TeacherCtx missing");
  return ctx;
}

/**
 * 교사 화면의 저장, 변경 요청. 실패해도 화면이 조용히 멈추지 않고 알림으로 이유를 알려 준다.
 * 성공하면 최신 상태를 다시 불러온다.
 */
export function useTeacherAction() {
  const { reload } = useTeacher();
  const toast = useToast();
  return useCallback(
    async (body: Record<string, unknown>, okMessage?: string) => {
      try {
        await teacherUpdate(body);
        await reload();
        if (okMessage) toast(okMessage, "ok");
        return true;
      } catch (e) {
        toast((e as Error).message || "처리하지 못했습니다.", "error");
        return false;
      }
    },
    [reload, toast],
  );
}

/** '제출 취소(다시 열기)' 공통 흐름: 확인 창 → 요청 → 알림 */
export function useReopen() {
  const confirm = useConfirm();
  const act = useTeacherAction();
  return useCallback(
    async (kind: "l1" | "l2" | "l3" | "l4" | "l5i" | "l5a", id: string, who: string, what: string) => {
      const ok = await confirm({
        title: `${who}이(가) 다시 고칠 수 있게 할까요?`,
        body: <p>{what} 제출을 취소하고 다시 쓰기 상태로 돌립니다. 이미 쓴 내용은 그대로 남습니다.</p>,
        confirmLabel: "다시 열기",
      });
      if (!ok) return false;
      return act({ action: "reopen", kind, id }, `${who}의 제출을 취소했습니다.`);
    },
    [confirm, act],
  );
}

export type ClearKind = "l1" | "l2" | "l3" | "l4" | "l5i" | "l5a" | "all";

/** '기록 초기화' 공통 흐름: 학생 한 명(4차시는 조 하나)의 기록을 지워 처음부터 다시 쓰게 한다. */
export function useClear() {
  const confirm = useConfirm();
  const act = useTeacherAction();
  return useCallback(
    async (kind: ClearKind, id: string, who: string, what: string) => {
      const ok = await confirm({
        title: `${who}의 ${what}을(를) 초기화할까요?`,
        body: (
          <>
            <p>{who}이(가) 쓴 {what}이(가) 지워지고 처음 상태로 돌아갑니다. 학생은 화면을 새로 고친 뒤 처음부터 다시 씁니다. 되돌릴 수 없으니 필요하면 먼저 데이터 내보내기로 백업해 두세요.</p>
            <p>다른 학생의 기록은 바뀌지 않습니다. 활동 이벤트 로그에는 초기화했다는 기록이 남습니다.</p>
          </>
        ),
        tone: "danger",
        confirmLabel: "초기화",
      });
      if (!ok) return false;
      return act({ action: "clear", kind, id }, `${who}의 ${what}을(를) 초기화했습니다.`);
    },
    [confirm, act],
  );
}
