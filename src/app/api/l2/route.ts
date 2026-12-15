import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { readJson, requireActiveLesson, requireStudent, str } from "@/lib/api";
import { getDb, logEvent, mutate, now } from "@/lib/db";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

async function handleGET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const db = await getDb();
  return NextResponse.json({ questions: db.l2Questions, response: db.l2[s.code] ?? null });
}

/** 2차시 배경지식 확인: 문항별 답 저장(save) / 제출(submit) */
async function handlePOST(req: Request) {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const blocked = await requireActiveLesson(s, 2);
  if (blocked) return blocked;
  const body = await readJson<{ action?: string; answers?: Record<string, unknown> }>(req);
  const db = await getDb();
  if (db.l2[s.code]?.submittedAt) return jsonError("이미 제출했습니다.", 409);
  const answers: Record<string, string> = {};
  for (const q of db.l2Questions) answers[q.id] = str(body.answers?.[q.id], 5000);
  const submit = body.action === "submit";
  if (submit && db.l2Questions.some((q) => !answers[q.id].trim())) return jsonError("모든 문항에 답해 주세요.");
  const response = await mutate((d) => {
    const r = { answers, updatedAt: now(), ...(submit ? { submittedAt: now() } : {}) };
    d.l2[s.code] = r;
    if (submit) logEvent(d, s.code, "l2.submit");
    return r;
  });
  return NextResponse.json({ response });
}

export const GET = withErrors(handleGET);
export const POST = withErrors(handlePOST);
