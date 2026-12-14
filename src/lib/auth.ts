import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { findStudent, getDb, studentSession } from "./db";

const STUDENT_COOKIE = "hl_student";
const TEACHER_COOKIE = "hl_teacher";

function secret() {
  return process.env.SESSION_SECRET || "history-lab-dev-secret";
}

export function teacherPasscode() {
  return process.env.TEACHER_PASSCODE || "teacher";
}

function sign(value: string) {
  const mac = crypto.createHmac("sha256", secret()).update(value).digest("base64url");
  return `${value}.${mac}`;
}

function verify(signed: string | undefined): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i < 0) return null;
  const value = signed.slice(0, i);
  const expected = sign(value);
  const a = Buffer.from(expected);
  const b = Buffer.from(signed);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return value;
}

const cookieOpts = { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 12 };

export function setStudentCookie(res: NextResponse, code: string) {
  res.cookies.set(STUDENT_COOKIE, sign(code), cookieOpts);
}

export function setTeacherCookie(res: NextResponse) {
  res.cookies.set(TEACHER_COOKIE, sign("teacher"), cookieOpts);
}

export function clearCookies(res: NextResponse) {
  res.cookies.set(STUDENT_COOKIE, "", { ...cookieOpts, maxAge: 0 });
  res.cookies.set(TEACHER_COOKIE, "", { ...cookieOpts, maxAge: 0 });
}

/** 로그인한 학생 (명단에서 빠졌으면 null) */
async function studentCode() {
  const jar = await cookies();
  return verify(jar.get(STUDENT_COOKIE)?.value);
}

export async function lessonSession() {
  const code = await studentCode();
  return code ? studentSession(code) : null;
}

export async function currentStudent() {
  const code = await studentCode();
  if (!code) return null;
  return findStudent(await getDb(), code) ?? null;
}

export async function isTeacher() {
  const jar = await cookies();
  return verify(jar.get(TEACHER_COOKIE)?.value) === "teacher";
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
