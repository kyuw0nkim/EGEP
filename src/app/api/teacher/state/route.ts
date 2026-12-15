import { NextResponse } from "next/server";
import { requireTeacher } from "@/lib/api";
import { aiInfo, aiMode } from "@/lib/ai";
import { classSettings, countEvents, getDb } from "@/lib/db";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

const pick = <T,>(rec: Record<string, T>, keys: Set<string>) =>
  Object.fromEntries(Object.entries(rec).filter(([k]) => keys.has(k))) as Record<string, T>;

/** 교사 화면용 상태. ?cls=1 로 고른 반의 학생, 조, 기록만 돌려준다. */
async function handleGET(req: Request) {
  const denied = await requireTeacher();
  if (denied) return denied;
  const db = await getDb();
  const asked = new URL(req.url).searchParams.get("cls") ?? "";
  const cls = db.classes.some((c) => c.id === asked) ? asked : (db.classes[0]?.id ?? "1");

  const students = db.students.filter((s) => s.cls === cls);
  const pairs = db.pairs.filter((p) => p.cls === cls);
  const codes = new Set(students.map((s) => s.code));
  const pairIds = new Set(pairs.map((p) => p.id));

  return NextResponse.json({
    cls,
    classes: db.classes.map((c) => ({ ...c, activeLesson: classSettings(db, c.id).activeLesson, students: db.students.filter((s) => s.cls === c.id).length })),
    settings: { ...db.settings, ...classSettings(db, cls) },
    students,
    pairs,
    sources: db.sources,
    factors: db.factors,
    l2Questions: db.l2Questions,
    caseMaterial: db.caseMaterial,
    l1: pick(db.l1, codes),
    l2: pick(db.l2, codes),
    l3: pick(db.l3, pairIds),
    l3Students: pick(db.l3Students ?? {}, codes),
    l4: pick(db.l4, pairIds),
    l5Individual: pick(db.l5Individual, codes),
    l5Arguments: pick(db.l5Arguments, codes),
    reviews: pick(db.reviews, codes),
    eventCount: await countEvents(),
    aiMode: aiMode(),
    aiInfo: aiInfo(),
    aiStatus: db.aiStatus ?? null,
  });
}

export const GET = withErrors(handleGET);
