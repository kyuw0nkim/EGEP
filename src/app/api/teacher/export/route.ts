import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { requireTeacher } from "@/lib/api";
import { EXPERTS, REVIEW_CHECKS, TEAM_FIELDS, shortId } from "@/lib/constants";
import { toCsv } from "@/lib/csv";
import { getDb, teamOfPair } from "@/lib/db";
import { factorLabel, perspectiveTags } from "@/lib/logic";

export const dynamic = "force-dynamic";

/** 연구용 내보내기. ?kind=students|l2|l4|l4-messages|l4-drafts|l5-teams|events|json */
export async function GET(req: Request) {
  const denied = await requireTeacher();
  if (denied) return denied;
  const kind = new URL(req.url).searchParams.get("kind") ?? "students";
  const db = getDb();
  const label = (e: string) => EXPERTS[e as keyof typeof EXPERTS]?.label ?? e;
  // 모든 반을 한 파일에 담고, 반·조·팀은 반 번호를 뗀 이름으로 따로 적는다.
  const className = (cls: string) => db.classes.find((c) => c.id === cls)?.name ?? `${cls}반`;
  let rows: (string | number | boolean | undefined)[][] = [];

  switch (kind) {
    case "json": {
      return new NextResponse(JSON.stringify(db, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="history-lab-${stamp()}.json"`,
        },
      });
    }
    case "students": {
      rows.push([
        "반",
        "학번",
        "조",
        "팀",
        "1차시 응답",
        "1차시 제출 시각",
        "5차시 응답",
        "5차시 제출 시각",
        ...REVIEW_CHECKS.map((c) => `검토:${c.label}`),
        "연구자 메모",
      ]);
      for (const s of db.students) {
        const r = db.reviews[s.code];
        rows.push([
          className(s.cls),
          s.code,
          shortId(s.pair),
          shortId(teamOfPair(db, s.pair)),
          db.l1[s.code]?.text,
          db.l1[s.code]?.submittedAt,
          db.l5Individual[s.code]?.text,
          db.l5Individual[s.code]?.submittedAt,
          ...REVIEW_CHECKS.map((c) => (r?.checks[c.key] ? 1 : 0)),
          r?.memo,
        ]);
      }
      break;
    }
    case "l2": {
      rows.push(["반", "학번", "조", ...db.l2Questions.map((q) => q.text), "제출 시각"]);
      for (const s of db.students) {
        const r = db.l2[s.code];
        rows.push([className(s.cls), s.code, shortId(s.pair), ...db.l2Questions.map((q) => r?.answers[q.id]), r?.submittedAt]);
      }
      break;
    }
    case "l4": {
      rows.push([
        "반",
        "조",
        "구성원",
        "3차시 공동 첫 생각",
        "오늘 알아보고 싶은 것",
        "관점 비교 메모",
        "인과관계 지도",
        "관점 순위(1→3)",
        "관점 태그",
        "최종 설명문",
        "새롭게 고려한 관점",
        "제출 시각",
      ]);
      for (const p of db.pairs) {
        const l4 = db.l4[p.id];
        rows.push([
          className(p.cls),
          shortId(p.id),
          db.students.filter((s) => s.pair === p.id).map((s) => s.code).join(" "),
          db.l3[p.id]?.firstThought,
          l4?.question,
          l4?.comparisonNote,
          l4?.links.map((l) => `${factorLabel(db.factors, l.a)} → ${factorLabel(db.factors, l.b)}${l.reason ? ` (${l.reason})` : ""}`).join(" | "),
          l4?.ranking.map(label).join(" > "),
          l4 ? perspectiveTags(l4, db.factors).map(label).join(" ") : "",
          l4?.finalText,
          l4?.reflection,
          l4?.submittedAt,
        ]);
      }
      break;
    }
    case "l4-messages": {
      rows.push(["반", "조", "단계", "전문가", "발화자", "입력 학생", "내용", "시각", "시연 응답"]);
      for (const p of db.pairs) {
        for (const m of db.l4[p.id]?.messages ?? []) {
          rows.push([
            className(p.cls),
            shortId(p.id),
            m.mode === "l4-compare" ? "관점 비교" : "초안 검토",
            label(m.expert),
            m.role === "student" ? "학생" : "전문가",
            m.author,
            m.text,
            m.at,
            m.mock ? 1 : 0,
          ]);
        }
      }
      break;
    }
    case "l4-drafts": {
      rows.push(["반", "조", "버전", "계기", "검토 전문가", "글자 수", "내용", "시각"]);
      for (const p of db.pairs) {
        (db.l4[p.id]?.draftVersions ?? []).forEach((v, i) => {
          rows.push([className(p.cls), shortId(p.id), i + 1, v.reason === "review" ? "전문가 검토 요청" : "최종 제출", v.reviewer ? label(v.reviewer) : "", v.text.length, v.text, v.at]);
        });
      }
      break;
    }
    case "l5-teams": {
      rows.push(["반", "팀", "구성 조", ...TEAM_FIELDS.map((f) => f.label), "마지막 수정", "제출 시각", "제출 학생"]);
      for (const t of db.teams) {
        const st = db.l5Teams[t.id];
        const times = Object.values(st?.fields ?? {}).map((f) => f?.updatedAt ?? "").sort();
        rows.push([
          className(t.cls),
          t.name,
          db.pairs.filter((p) => p.team === t.id).map((p) => `${shortId(p.id)}조`).join(" + "),
          ...TEAM_FIELDS.map((f) => st?.fields[f.key]?.text),
          times.at(-1),
          st?.submittedAt,
          st?.submittedBy,
        ]);
      }
      break;
    }
    case "events": {
      rows.push(["시각", "주체", "종류", "내용"]);
      for (const e of db.events) rows.push([e.at, e.actor, e.type, e.data ? JSON.stringify(e.data) : ""]);
      break;
    }
    default:
      return jsonError("알 수 없는 내보내기 종류입니다.");
  }

  return new NextResponse(toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="history-lab-${kind}-${stamp()}.csv"`,
    },
  });
}

function stamp() {
  return new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
}
