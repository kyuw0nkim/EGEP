import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { readJson, requireActiveLesson, requireStudent, str } from "@/lib/api";
import { getDb, logEvent, mutate, now, teamMembers, teamOfPair } from "@/lib/db";
import type { Student, TeamFieldKey } from "@/lib/types";

export const dynamic = "force-dynamic";

const FIELD_KEYS: TeamFieldKey[] = ["argument", "claim", "counter", "response"];

async function view(s: Student) {
  const db = await getDb();
  const individual = db.l5Individual[s.code] ?? null;
  const submitted = !!individual?.submittedAt;
  const teamId = teamOfPair(db, s.pair);
  const team = db.teams.find((t) => t.id === teamId);
  const teamOpen = db.settings.l5TeamOpen && submitted;
  return {
    code: s.code,
    individual,
    individualClosed: db.settings.l5IndividualClosed,
    // 1차시 응답은 사후 응답을 제출한 뒤, 교사가 허용한 경우에만 보여준다.
    pre: submitted && db.settings.l5ShowPreAfterSubmit ? db.l1[s.code] ?? null : null,
    teamStageOpen: db.settings.l5TeamOpen,
    team: teamOpen
      ? {
          id: teamId,
          name: team?.name ?? `${teamId}팀`,
          members: teamMembers(db, teamId),
          state: db.l5Teams[teamId] ?? { fields: {} },
        }
      : null,
    caseMaterial: teamOpen ? db.caseMaterial : null,
  };
}

export async function GET() {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  return NextResponse.json(await view(s));
}

export async function POST(req: Request) {
  const s = await requireStudent();
  if (s instanceof NextResponse) return s;
  const blocked = await requireActiveLesson(5);
  if (blocked) return blocked;
  const body = await readJson(req);
  const action = str(body.action, 30);
  const db = await getDb();
  const mine = db.l5Individual[s.code];

  if (action === "saveIndividual" || action === "submitIndividual") {
    if (mine?.submittedAt) return jsonError("이미 제출했습니다.", 409);
    if (db.settings.l5IndividualClosed) return jsonError("개인 응답 제출이 마감되었습니다.", 409);
    const text = str(body.text);
    const submit = action === "submitIndividual";
    if (submit && text.trim().length < 10) return jsonError("10자 이상 써 주세요.");
    await mutate((d) => {
      d.l5Individual[s.code] = { text, updatedAt: now(), ...(submit ? { submittedAt: now() } : {}) };
      if (submit) logEvent(d, s.code, "l5.individual.submit", { length: text.length });
    });
    return NextResponse.json(await view(s));
  }

  if (action === "saveTeamField" || action === "submitTeam") {
    if (!db.settings.l5TeamOpen) return jsonError("아직 협력 논증 단계가 열리지 않았습니다.", 403);
    if (!mine?.submittedAt) return jsonError("개인 응답을 먼저 제출해 주세요.", 403);
    const teamId = teamOfPair(db, s.pair);
    if (db.l5Teams[teamId]?.submittedAt) return jsonError("팀 논증문을 이미 제출했습니다.", 409);
    if (action === "saveTeamField") {
      const key = str(body.key, 20) as TeamFieldKey;
      if (!FIELD_KEYS.includes(key)) return jsonError("알 수 없는 항목입니다.");
      const text = str(body.text);
      await mutate((d) => {
        const t = (d.l5Teams[teamId] ??= { fields: {} });
        t.fields[key] = { text, updatedAt: now(), by: s.code };
      });
    } else {
      const fields = db.l5Teams[teamId]?.fields ?? {};
      if (!fields.argument?.text.trim() || !fields.claim?.text.trim()) {
        return jsonError("공동 논증문과 핵심 주장을 채운 뒤 제출해 주세요.");
      }
      await mutate((d) => {
        const t = (d.l5Teams[teamId] ??= { fields: {} });
        t.submittedAt = now();
        t.submittedBy = s.code;
        logEvent(d, `team:${teamId}`, "l5.team.submit", { by: s.code });
      });
    }
    return NextResponse.json(await view(s));
  }
  return jsonError("알 수 없는 요청입니다.");
}
