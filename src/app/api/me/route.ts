import { NextResponse } from "next/server";
import { lessonSession, jsonError } from "@/lib/auth";
import { classSettings, pairMembers } from "@/lib/db";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

async function handleGET() {
  const session = await lessonSession();
  if (!session) return jsonError("학번으로 다시 입장해 주세요.",401);
  const {db,student:s} = session;
  return NextResponse.json({
    code: s.code,
    cls: s.cls,
    className: db.classes.find((c) => c.id === s.cls)?.name ?? "",
    pair: s.pair,
    pairMembers: pairMembers(db, s.pair),
    activeLesson: classSettings(db, s.cls).activeLesson,
  });
}

export const GET = withErrors(handleGET);
