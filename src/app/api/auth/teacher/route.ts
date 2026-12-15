import { NextResponse } from "next/server";
import { jsonError, setTeacherCookie, teacherPasscode } from "@/lib/auth";
import { readJson, str } from "@/lib/api";
import { withErrors } from "@/lib/route";

async function handlePOST(req: Request) {
  const body = await readJson(req);
  if (str(body.passcode, 200) !== teacherPasscode()) return jsonError("비밀번호가 맞지 않습니다.", 401);
  const res = NextResponse.json({ ok: true });
  setTeacherCookie(res);
  return res;
}

export const POST = withErrors(handlePOST);
