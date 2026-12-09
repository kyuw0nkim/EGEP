import { NextResponse } from "next/server";
import { requireStudent } from "@/lib/api";
import { getDb, pairMembers, teamOfPair } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const db = await getDb();
  const team = teamOfPair(db, s.pair);
  return NextResponse.json({
    code: s.code,
    pair: s.pair,
    pairMembers: pairMembers(db, s.pair),
    team,
    activeLesson: db.settings.activeLesson,
  });
}
