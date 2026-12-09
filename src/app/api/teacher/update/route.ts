import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { readJson, requireTeacher, str } from "@/lib/api";
import { getDb, logEvent, mutate, now, replaceDb } from "@/lib/db";
import { createSeed, demoL3 } from "@/lib/seed";
import { EXPERT_IDS, type ExpertId, type Factor, type LessonNo, type Pair, type Settings, type Source, type Student, type Team } from "@/lib/types";

const isExpert = (v: unknown): v is ExpertId => typeof v === "string" && (EXPERT_IDS as string[]).includes(v);

const CATEGORY_WORDS: Record<string, ExpertId> = { 정치: "politics", 경제: "economy", 사회문화: "society", 사회: "society", 문화: "society" };

export async function POST(req: Request) {
  const denied = await requireTeacher();
  if (denied) return denied;
  const body = await readJson<Record<string, unknown>>(req);
  const action = str(body.action, 30);

  switch (action) {
    case "settings": {
      const patch = (body.patch ?? {}) as Partial<Settings>;
      await mutate((db) => {
        const s = db.settings;
        if (patch.activeLesson !== undefined && [0, 1, 2, 3, 4, 5].includes(Number(patch.activeLesson))) {
          s.activeLesson = Number(patch.activeLesson) as LessonNo;
        }
        for (const k of ["boardPublished", "l5TeamOpen", "l5IndividualClosed", "l5ShowPreAfterSubmit"] as const) {
          if (typeof patch[k] === "boolean") s[k] = patch[k];
        }
        if (patch.l4MaxTurns !== undefined) s.l4MaxTurns = Math.min(20, Math.max(1, Number(patch.l4MaxTurns) || 5));
        logEvent(db, "teacher", "settings", patch as Record<string, unknown>);
      });
      break;
    }
    case "roster": {
      // 한 줄에 "학생코드,조,팀"  예: S01,01,A
      const lines = str(body.text, 20000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const students: Student[] = [];
      const pairs = new Map<string, Pair>();
      const teams = new Map<string, Team>();
      for (const [i, line] of lines.entries()) {
        const [code, pair, team] = line.split(/[,\t]/).map((x) => x?.trim() ?? "");
        if (!code || !pair || !team) return jsonError(`${i + 1}번째 줄 형식이 맞지 않습니다: "${line}" (학생코드,조,팀)`);
        const c = code.toUpperCase();
        if (students.some((s) => s.code === c)) return jsonError(`학생 코드가 겹칩니다: ${c}`);
        const prev = pairs.get(pair);
        if (prev && prev.team !== team) return jsonError(`${pair}조가 서로 다른 팀에 들어 있습니다.`);
        students.push({ code: c, pair });
        pairs.set(pair, { id: pair, team });
        teams.set(team, { id: team, name: `${team}팀` });
      }
      if (!students.length) return jsonError("명단이 비어 있습니다.");
      await mutate((db) => {
        db.students = students;
        db.pairs = [...pairs.values()].sort((a, b) => a.id.localeCompare(b.id));
        db.teams = [...teams.values()].sort((a, b) => a.id.localeCompare(b.id));
        logEvent(db, "teacher", "roster", { students: students.length });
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
        if (op === "clearDemo") {
          for (const [k, v] of Object.entries(db.l3)) if (v.demo) delete db.l3[k];
        } else if (op === "reseedDemo") {
          const demo = demoL3(db.pairs.map((p) => p.id));
          for (const [k, v] of Object.entries(demo)) if (!db.l3[k]) db.l3[k] = v;
        } else if (op === "edit") {
          const pairId = str(body.pairId, 20);
          const summaries: Partial<Record<ExpertId, string>> = {};
          const raw = (body.summaries ?? {}) as Record<string, unknown>;
          for (const e of EXPERT_IDS) if (str(raw[e]).trim()) summaries[e] = str(raw[e], 1000);
          db.l3[pairId] = {
            firstThought: str(body.firstThought, 2000),
            summaries,
            visited: EXPERT_IDS.filter((e) => summaries[e]),
          };
        }
        logEvent(db, "teacher", `l3.${op}`);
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
        if (kind === "l4" && db.l4[id]) delete db.l4[id].submittedAt;
        if (kind === "l5i" && db.l5Individual[id]) delete db.l5Individual[id].submittedAt;
        if (kind === "l5t" && db.l5Teams[id]) delete db.l5Teams[id].submittedAt;
        logEvent(db, "teacher", "reopen", { kind, id });
      });
      break;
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
