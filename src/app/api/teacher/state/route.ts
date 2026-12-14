import { NextResponse } from "next/server";
import { requireTeacher } from "@/lib/api";
import { aiMode } from "@/lib/ai";
import { classSettings, getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const pick = <T,>(rec: Record<string, T>, keys: Set<string>) =>
  Object.fromEntries(Object.entries(rec).filter(([k]) => keys.has(k))) as Record<string, T>;

/** 교사 화면용 상태. ?cls=1 로 고른 반의 학생·조·팀·기록만 돌려준다. */
export async function GET(req: Request) {
  const denied = await requireTeacher();
  if (denied) return denied;
  const db = getDb();
  const asked = new URL(req.url).searchParams.get("cls") ?? "";
  const cls = db.classes.some((c) => c.id === asked) ? asked : (db.classes[0]?.id ?? "1");

  const students = db.students.filter((s) => s.cls === cls);
  const pairs = db.pairs.filter((p) => p.cls === cls);
  const teams = db.teams.filter((t) => t.cls === cls);
  const codes = new Set(students.map((s) => s.code));
  const pairIds = new Set(pairs.map((p) => p.id));
  const teamIds = new Set(teams.map((t) => t.id));

  return NextResponse.json({
    cls,
    classes: db.classes.map((c) => ({ ...c, activeLesson: classSettings(db, c.id).activeLesson, students: db.students.filter((s) => s.cls === c.id).length })),
    settings: { ...db.settings, ...classSettings(db, cls) },
    students,
    pairs,
    teams,
    sources: db.sources,
    factors: db.factors,
    l2Questions: db.l2Questions,
    caseMaterial: db.caseMaterial,
    l1: pick(db.l1, codes),
    l2: pick(db.l2, codes),
    l3: pick(db.l3, pairIds),
    l4: pick(db.l4, pairIds),
    l5Individual: pick(db.l5Individual, codes),
    l5Teams: pick(db.l5Teams, teamIds),
    reviews: pick(db.reviews, codes),
    eventCount: db.events.length,
    aiMode: aiMode(),
  });
}
