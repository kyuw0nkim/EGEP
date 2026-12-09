import { NextResponse } from "next/server";
import { jsonError, setStudentCookie } from "@/lib/auth";
import { findStudent, getDb, logEvent, mutate } from "@/lib/db";
import { readJson, str } from "@/lib/api";

export async function POST(req: Request) {
  const body = await readJson(req);
  const code = str(body.code, 20).trim().toUpperCase();
  const student = findStudent(await getDb(), code);
  if (!student) return jsonError("등록되지 않은 학생 코드입니다. 코드를 다시 확인해 주세요.", 404);
  await mutate((db) => logEvent(db, student.code, "login"));
  const res = NextResponse.json({ ok: true, code: student.code });
  setStudentCookie(res, student.code);
  return res;
}
