"use client";

import { api } from "./client";

export async function teacherUpdate(body: Record<string, unknown>) {
  return api<{ ok: true }>("/api/teacher/update", body);
}
