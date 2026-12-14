import { NextResponse } from "next/server";
import { requireStudent } from "@/lib/api";
import { classSettings, getDb, pairMembers, teamOfPair } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const db = getDb();
  const team = teamOfPair(db, s.pair);
  return NextResponse.json({
    code: s.code,
    cls: s.cls,
    className: db.classes.find((c) => c.id === s.cls)?.name ?? "",
    pair: s.pair,
    pairMembers: pairMembers(db, s.pair),
    team,
    activeLesson: classSettings(db, s.cls).activeLesson,
  });
}
