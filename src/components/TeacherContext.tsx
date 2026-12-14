"use client";

import { createContext, useContext } from "react";
import type { ClassRoom, ClassSettings, DB, LessonNo, Settings } from "@/lib/types";

/** 교사 화면은 한 번에 한 반을 본다. 학생·조·팀·기록은 고른 반의 것만 들어 있다. */
export type TeacherState = Omit<DB, "events" | "settings" | "classes" | "classSettings" | "version"> & {
  cls: string;
  classes: (ClassRoom & { activeLesson: LessonNo; students: number })[];
  settings: Settings & ClassSettings;
  eventCount: number;
  aiMode: "claude" | "mock";
};

export const TeacherCtx = createContext<{ state: TeacherState; reload: () => Promise<void> } | null>(null);

export function useTeacher() {
  const ctx = useContext(TeacherCtx);
  if (!ctx) throw new Error("TeacherCtx missing");
  return ctx;
}
