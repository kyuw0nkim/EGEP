import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { readJson, requireTeacher, str } from "@/lib/api";
import { aiMode, testAi } from "@/lib/ai";
import { classSettings, findStudent, getDb, logEvent, mutate, now, recordAi, replaceDb, syncL3Pair } from "@/lib/db";
import { classRoster, createSeed, demoL3 } from "@/lib/seed";
import { EXPERT_IDS, type DB, type ExpertId, type Factor, type ClassSettings, type LessonNo, type Pair, type Settings, type Source, type Student } from "@/lib/types";
import { withErrors } from "@/lib/route";

const isExpert = (v: unknown): v is ExpertId => typeof v === "string" && (EXPERT_IDS as string[]).includes(v);

/**
 * 학생 한 명의 3차시 기록을 지운 뒤 4차시가 불러오는 조 기록을 다시 맞춘다.
 * 짝도 기록이 없으면 처음처럼 시연 기록으로 돌린다. 교사가 직접 입력한 조 기록은 그대로 둔다.
 */
function resyncL3(db: DB, pairId: string) {
  if (db.l3[pairId]?.manual) return;
  const members = db.students.filter((s) => s.pair === pairId).map((s) => s.code);
  if (members.some((c) => db.l3Students?.[c])) syncL3Pair(db, pairId);
  else db.l3[pairId] = demoL3([pairId])[pairId];
}

const CLEAR_KINDS = ["l1", "l2", "l3", "l4", "l5i", "l5a", "all"] as const;
type ClearKind = (typeof CLEAR_KINDS)[number];

const CATEGORY_WORDS: Record<string, ExpertId> = { 정치: "politics", 경제: "economy", 사회문화: "society", 사회: "society", 문화: "society" };

async function handlePOST(req: Request) {
  const denied = await requireTeacher();
  if (denied) return denied;
  const body = await readJson<Record<string, unknown>>(req);
  const action = str(body.action, 30);
  const db0 = await getDb();
  const cls = db0.classes.some((c) => c.id === str(body.cls, 5)) ? str(body.cls, 5) : "";
  const needsClass = ["settings", "roster", "rosterDefault", "l3"];
  if (needsClass.includes(action) && !cls) return jsonError("반을 먼저 골라 주세요.");

  switch (action) {
    case "settings": {
      // 차시 열기, 게시판 공개, 5차시 단계는 반마다, 질문 수와 1차시 응답 보여주기는 모든 반 공통
      const patch = (body.patch ?? {}) as Partial<Settings & ClassSettings>;
      await mutate((db) => {
        const s = db.settings;
        const c = classSettings(db, cls);
        if (patch.activeLesson !== undefined && [0, 1, 2, 3, 4, 5].includes(Number(patch.activeLesson))) {
          // 1, 2차시는 한 시간에 함께 진행하므로 2를 받으면 1로 연다.
          const n = Number(patch.activeLesson) as LessonNo;
          c.activeLesson = n === 2 ? 1 : n;
        }
        for (const k of ["boardPublished", "l5CaseOpen", "l5IndividualClosed"] as const) {
          if (typeof patch[k] === "boolean") c[k] = patch[k];
        }
        if (typeof patch.l5ShowPreAfterSubmit === "boolean") s.l5ShowPreAfterSubmit = patch.l5ShowPreAfterSubmit;
        if (patch.l3MaxTurns !== undefined) s.l3MaxTurns = Math.min(20, Math.max(1, Number(patch.l3MaxTurns) || 5));
        if (patch.l4MaxTurns !== undefined) s.l4MaxTurns = Math.min(20, Math.max(1, Number(patch.l4MaxTurns) || 5));
        logEvent(db, "teacher", "settings", { cls, ...(patch as Record<string, unknown>) });
      });
      break;
    }
    case "roster": {
      // 고른 반의 명단만 바꾼다. 한 줄에 "학번,조"  예: 2101,01
      const lines = str(body.text, 20000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const students: Student[] = [];
      const pairs = new Map<string, Pair>();
      const others = new Set(db0.students.filter((s) => s.cls !== cls).map((s) => s.code));
      for (const [i, line] of lines.entries()) {
        const [code, pair] = line.split(/[,\t]/).map((x) => x?.trim() ?? "");
        if (!code || !pair) return jsonError(`${i + 1}번째 줄 형식이 맞지 않습니다: "${line}" (학번,조)`);
        const c = code.toUpperCase();
        if (students.some((s) => s.code === c)) return jsonError(`학번이 겹칩니다: ${c}`);
        if (others.has(c)) return jsonError(`${c}은(는) 다른 반 명단에 있습니다.`);
        const pairId = `${cls}-${pair.padStart(2, "0")}`;
        students.push({ code: c, cls, pair: pairId });
        pairs.set(pairId, { id: pairId, cls });
      }
      if (!students.length) return jsonError("명단이 비어 있습니다.");
      await mutate((db) => {
        db.students = [...db.students.filter((s) => s.cls !== cls), ...students];
        db.pairs = [...db.pairs.filter((p) => p.cls !== cls), ...[...pairs.values()].sort((x, y) => x.id.localeCompare(y.id))];
        logEvent(db, "teacher", "roster", { cls, students: students.length });
      });
      break;
    }
    case "rosterDefault": {
      // 고른 반을 학번 순서 기본 구성(n명)으로 다시 만든다.
      const count = Math.min(40, Math.max(2, Number(body.count) || 26));
      const r = classRoster(cls, count);
      await mutate((db) => {
        db.students = [...db.students.filter((s) => s.cls !== cls), ...r.students];
        db.pairs = [...db.pairs.filter((p) => p.cls !== cls), ...r.pairs];
        logEvent(db, "teacher", "rosterDefault", { cls, count });
      });
      break;
    }
    case "sources": {
      const list = Array.isArray(body.sources) ? body.sources : [];
      const sources: Source[] = [];
      for (const raw of list as Record<string, unknown>[]) {
        const id = str(raw.id, 30).trim();
        if (!id) continue;
        sources.push({
          id,
          title: str(raw.title, 300),
          expert: isExpert(raw.expert) ? raw.expert : "",
          citation: str(raw.citation, 500),
          body: str(raw.body, 20000),
        });
      }
      await mutate((db) => {
        db.sources = sources;
        logEvent(db, "teacher", "sources", { count: sources.length });
      });
      break;
    }
    case "case": {
      await mutate((db) => {
        db.caseMaterial = { title: str(body.title, 300) || "중동 분쟁 사례 자료", body: str(body.body, 50000) };
        logEvent(db, "teacher", "caseMaterial");
      });
      break;
    }
    case "l2Questions": {
      const lines = str(body.text, 10000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return jsonError("문항을 한 개 이상 입력해 주세요.");
      await mutate((db) => {
        db.l2Questions = lines.map((text, i) => ({ id: `q${i + 1}`, text }));
        logEvent(db, "teacher", "l2Questions", { count: lines.length });
      });
      break;
    }
    case "factors": {
      // 한 줄에 "범주,요인"  예: 경제,대공황과 경제 위기
      const lines = str(body.text, 10000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const current = await getDb();
      const factors: Factor[] = [];
      for (const [i, line] of lines.entries()) {
        const idx = line.search(/[,\t]/);
        const cat = CATEGORY_WORDS[line.slice(0, idx).trim()];
        const label = line.slice(idx + 1).trim();
        if (idx < 0 || !cat || !label) return jsonError(`${i + 1}번째 줄 형식이 맞지 않습니다: "${line}" (정치/경제/사회문화,요인)`);
        const existing = current.factors.find((f) => f.label === label);
        factors.push({ id: existing?.id ?? `f-${i + 1}-${Date.now().toString(36)}`, label, category: cat });
      }
      await mutate((db) => {
        db.factors = factors;
        logEvent(db, "teacher", "factors", { count: factors.length });
      });
      break;
    }
    case "l3": {
      const op = str(body.op, 20);
      await mutate((db) => {
        const inClass = new Set(db.pairs.filter((p) => p.cls === cls).map((p) => p.id));
        if (op === "clearDemo") {
          for (const [k, v] of Object.entries(db.l3)) if (v.demo && inClass.has(k)) delete db.l3[k];
        } else if (op === "reseedDemo") {
          const demo = demoL3([...inClass]);
          for (const [k, v] of Object.entries(demo)) if (!db.l3[k]) db.l3[k] = v;
        } else if (op === "edit") {
          const pairId = str(body.pairId, 20);
          if (!inClass.has(pairId)) return;
          const summaries: Partial<Record<ExpertId, string>> = {};
          const raw = (body.summaries ?? {}) as Record<string, unknown>;
          for (const e of EXPERT_IDS) if (str(raw[e]).trim()) summaries[e] = str(raw[e], 1000);
          // 3차시 화면 기록(대화, 학생별 글, 카드 열람)은 남기고, 4차시가 불러오는 세 칸만 바꾼다.
          const prev = db.l3[pairId] && !db.l3[pairId].demo ? db.l3[pairId] : undefined;
          db.l3[pairId] = {
            ...prev,
            firstThought: str(body.firstThought, 2000),
            summaries,
            visited: EXPERT_IDS.filter((e) => summaries[e]),
            manual: true,
          };
        }
        logEvent(db, "teacher", `l3.${op}`, { cls });
      });
      break;
    }
    case "review": {
      const code = str(body.code, 20);
      const checksRaw = (body.checks ?? {}) as Record<string, unknown>;
      await mutate((db) => {
        db.reviews[code] = {
          checks: {
            newPerspective: !!checksRaw.newPerspective,
            causal: !!checksRaw.causal,
            otherInterpretation: !!checksRaw.otherInterpretation,
            evidence: !!checksRaw.evidence,
          },
          memo: str(body.memo, 5000),
          updatedAt: now(),
        };
      });
      break;
    }
    case "reopen": {
      // 학생이 제출한 것을 다시 고칠 수 있게 연다 (기록은 남김)
      const kind = str(body.kind, 10);
      const id = str(body.id, 20);
      await mutate((db) => {
        if (kind === "l1" && db.l1[id]) delete db.l1[id].submittedAt;
        if (kind === "l2" && db.l2[id]) delete db.l2[id].submittedAt;
        if (kind === "l3" && db.l3Students?.[id]) delete db.l3Students[id].submittedAt;
        if (kind === "l4" && db.l4[id]) delete db.l4[id].submittedAt;
        if (kind === "l5i" && db.l5Individual[id]) delete db.l5Individual[id].submittedAt;
        if (kind === "l5a" && db.l5Arguments[id]) delete db.l5Arguments[id].submittedAt;
        logEvent(db, "teacher", "reopen", { kind, id });
      });
      break;
    }
    case "clear": {
      // 학생 한 명(4차시는 조 하나)의 기록을 지워 처음부터 다시 쓰게 한다. 다른 학생 기록은 건드리지 않는다.
      // 이벤트 로그는 연구 기록이므로 지우지 않고, 초기화했다는 기록을 남긴다.
      const kind = str(body.kind, 10) as ClearKind;
      const id = str(body.id, 20);
      if (!CLEAR_KINDS.includes(kind)) return jsonError("알 수 없는 기록입니다.");
      if (kind === "l4" ? !db0.pairs.some((p) => p.id === id) : !findStudent(db0, id)) return jsonError("명단에 없는 학번(조)입니다.");
      await mutate((db) => {
        if (kind === "l4") {
          delete db.l4[id];
        } else {
          const s = findStudent(db, id);
          if (!s) return;
          const code = s.code;
          const all = kind === "all";
          if (all || kind === "l1") delete db.l1[code];
          if (all || kind === "l2") delete db.l2[code];
          if (all || kind === "l3") {
            if (db.l3Students?.[code]) delete db.l3Students[code];
            resyncL3(db, s.pair);
          }
          if (all || kind === "l5i") delete db.l5Individual[code];
          if (all || kind === "l5a") delete db.l5Arguments[code];
          if (all) delete db.reviews[code];
        }
        logEvent(db, "teacher", "clear", { kind, id });
      });
      break;
    }
    case "l3DeleteTurn": {
      // 3차시 대화에서 학생 질문 한 개와 그 질문에 대한 전문가 답을 지운다. 제출했으면 다시 쓸 수 있게 연다.
      const code = str(body.code, 20);
      const messageId = str(body.messageId, 40);
      const student = findStudent(db0, code);
      if (!student) return jsonError("명단에 없는 학번입니다.");
      const removed = await mutate((db) => {
        const l3 = db.l3Students?.[student.code];
        if (!l3) return null;
        const i = l3.messages.findIndex((m) => m.id === messageId && m.role === "student");
        if (i < 0) return null;
        const q = l3.messages[i];
        // 같은 전문가의 바로 다음 답(인사 제외)이 이 질문의 답이다.
        const j = l3.messages.findIndex((m, k) => k > i && m.expert === q.expert && m.role === "expert" && !m.greeting);
        const next = l3.messages.findIndex((m, k) => k > i && m.expert === q.expert && m.role === "student");
        const answer = j >= 0 && (next < 0 || j < next) ? l3.messages[j] : undefined;
        l3.messages = l3.messages.filter((m) => m !== q && m !== answer);
        delete l3.submittedAt;
        if (l3.step === 5) l3.step = 4;
        l3.updatedAt = now();
        resyncL3(db, student.pair);
        logEvent(db, "teacher", "l3.deleteTurn", { code: student.code, expert: q.expert, question: q.text, answer: answer?.text ?? "" });
        return q;
      });
      if (!removed) return jsonError("지울 대화를 찾지 못했습니다. 화면을 새로 고쳐 주세요.");
      break;
    }
    case "aiTest": {
      // 아주 짧은 요청을 하나 보내 AI 연결을 확인한다.
      const r = await testAi();
      if (aiMode() !== "mock") {
        await mutate((db) =>
          recordAi(
            db,
            r.ok
              ? { ok: true, mode: aiMode(), model: r.model, where: "test", ms: r.ms }
              : { ok: false, mode: aiMode(), where: "test", ms: r.ms, kind: r.error.kind, message: r.error.teacher, detail: r.error.detail },
            "teacher",
          ),
        );
      }
      return NextResponse.json({ ok: true, test: r });
    }
    case "reset": {
      if (body.confirm !== "RESET") return jsonError("확인 문구가 맞지 않습니다.");
      await replaceDb(createSeed());
      break;
    }
    default:
      return jsonError("알 수 없는 요청입니다.");
  }
  return NextResponse.json({ ok: true });
}

export const POST = withErrors(handlePOST);
