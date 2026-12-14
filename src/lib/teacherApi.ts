"use client";

import { api } from "./client";

/** 교사가 지금 보고 있는 반. 반마다 따로 저장되는 설정(차시 열기 등)에 함께 보낸다. */
let currentClass = "1";

export function setTeacherClass(cls: string) {
  currentClass = cls;
}

export async function teacherUpdate(body: Record<string, unknown>) {
  return api<{ ok: true }>("/api/teacher/update", { cls: currentClass, ...body });
}
