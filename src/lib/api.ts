import { NextResponse } from "next/server";
import { currentStudent, isTeacher, jsonError } from "./auth";
import { getDb } from "./db";
import { LESSON_TITLES } from "./constants";
import type { Student } from "./types";

export async function requireStudent(): Promise<Student | NextResponse> {
  const s = await currentStudent();
  if (!s) return jsonError("학생 코드로 다시 입장해 주세요.", 401);
  return s;
}

export async function requireTeacher(): Promise<NextResponse | null> {
  if (!(await isTeacher())) return jsonError("교사 로그인이 필요합니다.", 401);
  return null;
}

/** 해당 차시가 진행 중일 때만 학생 입력을 받는다. */
export async function requireActiveLesson(n: number): Promise<NextResponse | null> {
  const active = (await getDb()).settings.activeLesson;
  if (active !== n) {
    return jsonError(
      active === 0
        ? "지금은 활동 시간이 아닙니다. 선생님 안내를 기다려 주세요."
        : `지금은 ${LESSON_TITLES[active]} 활동 시간입니다.`,
      403,
    );
  }
  return null;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export function str(v: unknown, max = 20000): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}
