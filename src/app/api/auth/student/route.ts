import { NextResponse } from "next/server";
import { jsonError, setStudentCookie } from "@/lib/auth";
import { studentSession, logEvent } from "@/lib/db";
import { readJson, str } from "@/lib/api";
import { withErrors } from "@/lib/route";

async function handlePOST(req: Request) {
  const body = await readJson(req);
  const code = str(body.code, 20).trim().toUpperCase();
  const session = code ? await studentSession(code) : null;
  if (!session) return jsonError("등록되지 않은 학번입니다. 학번 네 자리를 다시 확인해 주세요.", 404);
  const {student,mutate} = session;
  await mutate((db) => logEvent(db, student.code, "login"));
  const res = NextResponse.json({ ok: true, code: student.code });
  setStudentCookie(res, student.code);
  return res;
}

export const POST = withErrors(handlePOST);
