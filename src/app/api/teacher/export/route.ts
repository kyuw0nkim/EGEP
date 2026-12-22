import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { requireTeacher } from "@/lib/api";
import { EXPERTS, REVIEW_CHECKS, ARGUMENT_FIELDS, LEGACY_ARGUMENT_FIELDS, shortId } from "@/lib/constants";
import { toCsv } from "@/lib/csv";
import { getCard } from "@/lib/cards";
import { getDb, getEvents } from "@/lib/db";
import { factorLabel, l3Asked, perspectiveTags } from "@/lib/logic";
import { EXPERT_IDS } from "@/lib/types";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";

/** 연구용 내보내기. ?kind=students|l2|l3|l3-messages|l3-cards|l4|l4-messages|l4-drafts|l5-arguments|events|json */
async function handleGET(req: Request) {
  const denied = await requireTeacher();
  if (denied) return denied;
  const kind = new URL(req.url).searchParams.get("kind") ?? "students";
  const db = await getDb();
  const label = (e: string) => EXPERTS[e as keyof typeof EXPERTS]?.label ?? e;
  // 모든 반을 한 파일에 담고, 반, 조는 반 번호를 뗀 이름으로 따로 적는다.
  const className = (cls: string) => db.classes.find((c) => c.id === cls)?.name ?? `${cls}반`;
  let rows: (string | number | boolean | undefined)[][] = [];

  switch (kind) {
    case "json": {
      return new NextResponse(JSON.stringify({ ...db, events: await getEvents() }, null, 2), {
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
    case "l3": {
      // 학생 한 명에 한 줄: 3차시는 1인 학습이라 모두 그 학생 자신의 기록이다.
      rows.push([
        "반",
        "학번",
        "조",
        "기록 종류",
        "첫 생각",
        "첫 생각 마지막 수정",
        ...EXPERT_IDS.flatMap((e) => [`${label(e)} 한 줄 정리`, `${label(e)} 정리 마지막 수정`]),
        ...EXPERT_IDS.map((e) => `${label(e)} 질문 수`),
        "근거 없는 답 수",
        "카드 열기 수",
        "시작 시각",
        "제출 시각",
      ]);
      for (const s of db.students) {
        const me = db.l3Students?.[s.code];
        const pairRec = db.l3[s.pair];
        if (me) {
          rows.push([
            className(s.cls),
            s.code,
            shortId(s.pair),
            pairRec?.manual ? "3차시 화면(조 기록은 교사 수정)" : "3차시 화면",
            me.firstThought?.text,
            me.firstThought?.updatedAt,
            ...EXPERT_IDS.flatMap((e) => [me.summaries[e]?.text, me.summaries[e]?.updatedAt]),
            ...EXPERT_IDS.map((e) => l3Asked(me, e)),
            me.messages.filter((m) => m.role === "expert" && !m.greeting && !m.refused && !(m.cards ?? []).length).length,
            me.cardViews.filter((v) => v.action === "open").length,
            me.startedAt,
            me.submittedAt,
          ]);
        } else if (pairRec) {
          // 학생 화면 기록 없이 교사가 넣은 조 기록(또는 시연 기록)
          rows.push([
            className(s.cls),
            s.code,
            shortId(s.pair),
            pairRec.demo ? "시연" : "교사 입력(조)",
            pairRec.firstThought,
            "",
            ...EXPERT_IDS.flatMap((e) => [pairRec.summaries[e], ""]),
            ...EXPERT_IDS.map(() => ""),
            "",
            "",
            "",
            "",
          ]);
        }
      }
      break;
    }
    case "l3-messages": {
      rows.push([
        "반",
        "학번",
        "조",
        "전문가",
        "몇 번째 질문",
        "발화자",
        "내용",
        "인용 카드",
        "인용 카드 수",
        "사료 인용 없음",
        "확인 안 된 카드 번호",
        "답 거절",
        "고정 인사",
        "시각",
        "메시지 id",
        "시연 응답",
        "모델",
      ]);
      for (const st of db.students) {
        const l3 = db.l3Students?.[st.code];
        if (!l3) continue;
        const turn: Record<string, number> = {};
        for (const m of l3.messages) {
          if (m.role === "student") turn[m.expert] = (turn[m.expert] ?? 0) + 1;
          const isAnswer = m.role === "expert" && !m.greeting;
          rows.push([
            className(st.cls),
            st.code,
            shortId(st.pair),
            label(m.expert),
            m.greeting ? 0 : (turn[m.expert] ?? 0),
            m.role === "student" ? "학생" : "전문가",
            m.text,
            (m.cards ?? []).join(" "),
            isAnswer ? (m.cards ?? []).length : "",
            isAnswer && !m.refused && !(m.cards ?? []).length ? 1 : 0,
            (m.unknownCards ?? []).join(" "),
            m.refused ? 1 : 0,
            m.greeting ? 1 : 0,
            m.at,
            m.id,
            m.mock ? 1 : 0,
            m.model,
          ]);
        }
      }
      break;
    }
    case "l3-cards": {
      rows.push(["반", "학번", "조", "시각", "전문가", "카드", "자료", "쪽", "동작", "펼친 시간(초)", "메시지 id", "카드 요약"]);
      for (const st of db.students) {
        const l3 = db.l3Students?.[st.code];
        if (!l3) continue;
        for (const v of l3.cardViews) {
          const c = getCard(v.cardId);
          rows.push([
            className(st.cls),
            st.code,
            shortId(st.pair),
            v.at,
            label(v.expert),
            v.cardId,
            c?.sourceShort,
            c?.page,
            v.action === "open" ? "열기" : "닫기",
            v.ms !== undefined ? Math.round(v.ms / 100) / 10 : "",
            v.messageId,
            c?.summary,
          ]);
        }
      }
      break;
    }
    case "l4": {
      rows.push([
        "반",
        "조",
        "구성원",
        "3차시 첫 생각",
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
      rows.push(["반", "조", "단계", "전문가", "발화자", "입력 학생", "내용", "시각", "시연 응답", "모델"]);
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
            m.model,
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
    case "l5-arguments": {
      rows.push(["반", "학번", "조", ...ARGUMENT_FIELDS.map((f) => f.label), ...LEGACY_ARGUMENT_FIELDS.map((f) => f.label), "마지막 수정", "제출 시각"]);
      for (const s of db.students) {
        const a = db.l5Arguments[s.code];
        if (!a) continue;
        rows.push([className(s.cls), s.code, shortId(s.pair), ...ARGUMENT_FIELDS.map((f) => (f.lead && a.fields[f.key]?.trim() ? `${f.lead} ${a.fields[f.key]}` : a.fields[f.key])), ...LEGACY_ARGUMENT_FIELDS.map((f) => a.fields[f.key]), a.updatedAt, a.submittedAt]);
      }
      break;
    }
    case "events": {
      rows.push(["시각", "주체", "종류", "내용"]);
      for (const e of await getEvents()) rows.push([e.at, e.actor, e.type, e.data ? JSON.stringify(e.data) : ""]);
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

export const GET = withErrors(handleGET);
