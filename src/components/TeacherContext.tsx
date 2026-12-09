"use client";

import { createContext, useContext } from "react";
import type { DB } from "@/lib/types";

export type TeacherState = Omit<DB, "events"> & { eventCount: number; aiMode: "claude" | "mock" };

export const TeacherCtx = createContext<{ state: TeacherState; reload: () => Promise<void> } | null>(null);

export function useTeacher() {
  const ctx = useContext(TeacherCtx);
  if (!ctx) throw new Error("TeacherCtx missing");
  return ctx;
}
