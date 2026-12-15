import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { readJson, requireActiveLesson, requireStudent, str } from "@/lib/api";
import { getDb, logEvent, mutate, now } from "@/lib/db";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

async function handleGET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  return NextResponse.json({ writing: (await (await getDb())).l1[s.code] ?? null });
}

/** 1차시 사전 글쓰기: 저장(save) / 제출(submit). 제출 후에는 고칠 수 없다. */
async function handlePOST(req: Request) {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const blocked = await requireActiveLesson(s, 1);
  if (blocked) return blocked;
  const body = await readJson(req);
  const action = str(body.action, 20);
  const text = str(body.text);
  const existing = (await (await getDb())).l1[s.code];
  if (existing?.submittedAt) return jsonError("이미 제출했습니다.", 409);
  if (action === "submit" && text.trim().length < 10) return jsonError("10자 이상 써 주세요.");
  const writing = await mutate((db) => {
    const w = { text, updatedAt: now(), ...(action === "submit" ? { submittedAt: now() } : {}) };
    db.l1[s.code] = w;
    if (action === "submit") logEvent(db, s.code, "l1.submit", { length: text.length });
    return w;
  });
  return NextResponse.json({ writing });
}

export const GET = withErrors(handleGET);
export const POST = withErrors(handlePOST);
