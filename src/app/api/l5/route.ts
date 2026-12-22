import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { readJson, requireActiveLesson, requireStudent, str } from "@/lib/api";
import { classSettings, getDb, logEvent, mutate, now } from "@/lib/db";
import type { ArgumentFieldKey, Student } from "@/lib/types";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

const FIELD_KEYS: ArgumentFieldKey[] = ["argument", "claim", "article", "counter", "response"];

/** 5차시는 모두 개인 활동이다: ① 사후 응답(1차시와 같은 질문) → ② 사례 자료를 읽고 개인 논설문 */
async function view(s: Student) {
  const db = await getDb();
  const cs = classSettings(db, s.cls);
  const individual = db.l5Individual[s.code] ?? null;
  const submitted = !!individual?.submittedAt;
  const caseOpen = cs.l5CaseOpen && submitted;
  return {
    code: s.code,
    individual,
    individualClosed: cs.l5IndividualClosed,
    // 1차시 응답은 사후 응답을 제출한 뒤, 교사가 허용한 경우에만 보여준다.
    pre: submitted && db.settings.l5ShowPreAfterSubmit ? db.l1[s.code] ?? null : null,
    caseStageOpen: cs.l5CaseOpen,
    argument: caseOpen ? db.l5Arguments[s.code] ?? { fields: {}, updatedAt: "" } : null,
    caseMaterial: caseOpen ? db.caseMaterial : null,
  };
}

async function handleGET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  return NextResponse.json(await view(s));
}

async function handlePOST(req: Request) {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const blocked = await requireActiveLesson(s, 5);
  if (blocked) return blocked;
  const body = await readJson(req);
  const action = str(body.action, 30);
  const db = await getDb();
  const mine = db.l5Individual[s.code];

  if (action === "saveIndividual" || action === "submitIndividual") {
    if (mine?.submittedAt) return jsonError("이미 제출했습니다.", 409);
    if (classSettings(db, s.cls).l5IndividualClosed) return jsonError("개인 응답 제출이 마감되었습니다.", 409);
    const text = str(body.text);
    const submit = action === "submitIndividual";
    if (submit && text.trim().length < 10) return jsonError("10자 이상 써 주세요.");
    await mutate((d) => {
      d.l5Individual[s.code] = { text, updatedAt: now(), ...(submit ? { submittedAt: now() } : {}) };
      if (submit) logEvent(d, s.code, "l5.individual.submit", { length: text.length });
    });
    return NextResponse.json(await view(s));
  }

  if (action === "saveArgument" || action === "submitArgument") {
    if (!classSettings(db, s.cls).l5CaseOpen) return jsonError("아직 사례 논설문 단계가 열리지 않았습니다.", 403);
    if (!mine?.submittedAt) return jsonError("두 번째 생각을 먼저 제출해 주세요.", 403);
    if (db.l5Arguments[s.code]?.submittedAt) return jsonError("논설문을 이미 제출했습니다.", 409);
    const raw = (body.fields ?? {}) as Record<string, unknown>;
    const fields: Partial<Record<ArgumentFieldKey, string>> = {};
    for (const k of FIELD_KEYS) fields[k] = str(raw[k], 10000);
    const submit = action === "submitArgument";
    if (submit && (!fields.argument?.trim() || !fields.claim?.trim() || !fields.article?.trim()))
      return jsonError("논설문, 핵심 주장, 기사 마지막 문단을 모두 채운 뒤 제출해 주세요.");
    await mutate((d) => {
      d.l5Arguments[s.code] = { fields, updatedAt: now(), ...(submit ? { submittedAt: now() } : {}) };
      if (submit) logEvent(d, s.code, "l5.argument.submit", { length: fields.argument?.length ?? 0 });
    });
    return NextResponse.json(await view(s));
  }
  return jsonError("알 수 없는 요청입니다.");
}

export const GET = withErrors(handleGET);
export const POST = withErrors(handlePOST);
