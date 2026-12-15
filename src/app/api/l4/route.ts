import { NextResponse } from "next/server";
import { replyStream } from "@/lib/stream";
import { jsonError, lessonSession } from "@/lib/auth";
import { readJson, lessonOpen, str } from "@/lib/api";
import { aiMode, expertChatReply, expertDraftReview, explainAiError, type ExpertReply } from "@/lib/ai";
import { nextReviewer } from "@/lib/logic";
import { classSettings, getL4, logEvent, newId, now, pairMembers, recordAi } from "@/lib/db";
import { EXPERT_IDS, type DB, type ChatMessage, type ExpertId } from "@/lib/types";
import { withErrors } from "@/lib/route";

export const dynamic = "force-dynamic";
// 전문가(AI) 응답을 기다리는 동안 서버리스 함수가 끊기지 않도록 한다.
export const maxDuration = 60;

function view(db: DB, pairId: string, cls: string) {
  const members = pairMembers(db, pairId);
  // 3차시는 1인 학습이었다. 4차시에는 짝 두 사람의 3차시 활동을 처음부터 함께 본다.
  const l3Talks = Object.fromEntries(
    members.flatMap((code) => {
      const r = db.l3Students?.[code];
      return r ? [[code, { firstThought: r.firstThought?.text ?? "", summaries: r.summaries, messages: r.messages.filter((m) => !m.greeting) }]] : [];
    }),
  );
  return {
    pairId,
    members,
    l3: db.l3[pairId] ?? null,
    l3Talks,
    l4: db.l4[pairId] ?? null,
    factors: db.factors,
    sources: db.sources.map((s) => ({ id: s.id, title: s.title, expert: s.expert })),
    maxTurns: db.settings.l4MaxTurns,
    boardPublished: classSettings(db, cls).boardPublished,
    aiMode: aiMode(),
  };
}

async function handleGET() {
  const session = await lessonSession();
  if (!session) return jsonError("학번으로 다시 입장해 주세요.", 401);
  const { db, student: s } = session;
  return NextResponse.json(view(db, s.pair, s.cls));
}

const isExpert = (v: unknown): v is ExpertId => typeof v === "string" && (EXPERT_IDS as string[]).includes(v);

/** AI 호출 실패: 이유를 기록하고 학생에게 짧은 안내를 돌려준다. */
async function aiFailed(mutate: (fn: (d: DB) => void) => Promise<void>, err: unknown, actor: string, pairId: string, started: number) {
  const why = explainAiError(err);
  await mutate((d) =>
    recordAi(
      d,
      { ok: false, mode: aiMode(), where: "l4", ms: Date.now() - started, kind: why.kind, message: why.teacher, detail: why.detail },
      actor,
    ),
  ).catch(() => {});
  console.error(`l4 ai failed: pair ${pairId}, ${why.kind}`);
  return jsonError(why.student, 502);
}

async function handlePOST(req: Request) {
  const session = await lessonSession();
  if (!session) return jsonError("학번으로 다시 입장해 주세요.", 401);
  const { db, student: s } = session;
  const { mutate } = session;
  if (!lessonOpen(classSettings(db, s.cls).activeLesson, 4)) return jsonError("진행 중인 차시가 아닙니다.", 403);
  const body = await readJson(req);
  const action = str(body.action, 30);
  const pairId = s.pair;
  const actor = `pair:${pairId}`;
  const current = getL4(db, pairId);
  const members = pairMembers(db, pairId);

  const locked = !!current.submittedAt;
  const editable = ["save", "addLink", "removeLink", "ranking", "chat", "review", "submit"];
  if (locked && editable.includes(action) && !(action === "save" && body.field === "reflection")) {
    return jsonError("이미 제출한 설명문입니다.", 409);
  }

  return replyStream(req, async (emit) => {
    switch (action) {
      case "save": {
        const field = str(body.field, 30);
        if (!["question", "comparisonNote", "draft", "reflection"].includes(field)) return jsonError("알 수 없는 항목입니다.");
        const value = str(body.value);
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          (l4 as unknown as Record<string, string>)[field] = value;
          l4.updatedAt = now();
        });
        break;
      }
      case "step": {
        const step = Math.min(5, Math.max(1, Number(body.step) || 1));
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          if (l4.step !== step) logEvent(d, actor, "l4.step", { step });
          l4.step = step;
        });
        break;
      }
      case "addLink": {
        const a = str(body.a, 60);
        const b = str(body.b, 60);
        const ids = new Set(db.factors.map((f) => f.id));
        if (!ids.has(a) || !ids.has(b)) return jsonError("원인과 영향받는 요인을 골라 주세요.");
        if (a === b) return jsonError("서로 다른 두 요인을 골라 주세요.");
        if (current.links.some((l) => l.a === a && l.b === b)) return jsonError("이미 추가한 관계입니다.");
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          l4.links.push({ id: newId("l-"), a, b, reason: str(body.reason, 1000), at: now() });
          l4.updatedAt = now();
          logEvent(d, actor, "l4.link.add", { a, b });
        });
        break;
      }
      case "removeLink": {
        const id = str(body.id, 60);
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          l4.links = l4.links.filter((l) => l.id !== id);
          logEvent(d, actor, "l4.link.remove", { id });
        });
        break;
      }
      case "ranking": {
        const r = Array.isArray(body.ranking) ? body.ranking : [];
        if (r.length !== 3 || !r.every(isExpert) || new Set(r).size !== 3) return jsonError("세 관점의 순위를 모두 정해 주세요.");
        if (current.messages.some((m) => m.mode === "l4-review")) {
          return jsonError("전문가 초안 검토를 시작한 뒤에는 순위를 바꿀 수 없습니다.", 409);
        }
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          l4.ranking = r as ExpertId[];
          logEvent(d, actor, "l4.ranking", { ranking: r });
        });
        break;
      }
      case "chat": {
        const expert = body.expert;
        if (!isExpert(expert)) return jsonError("전문가를 골라 주세요.");
        const author = str(body.author, 20);
        if (!members.includes(author)) return jsonError("입력하는 학생을 골라 주세요.");
        const text = str(body.text, 1000).trim();
        if (!text) return jsonError("질문을 입력해 주세요.");
        const history = current.messages.filter((m) => m.mode === "l4-compare" && m.expert === expert);
        const turns = history.filter((m) => m.role === "student").length;
        if (turns >= db.settings.l4MaxTurns)
          return jsonError(`이 전문가와는 최대 ${db.settings.l4MaxTurns}번까지 질문할 수 있습니다.`, 409);

        const studentMsg: ChatMessage = { id: newId("m-"), mode: "l4-compare", expert, role: "student", author, text, at: now() };
        let reply: ExpertReply;
        const started = Date.now();
        try {
          reply = await expertChatReply(
            { expert, l3: db.l3[pairId], question: current.question, sources: db.sources },
            history,
            text,
            author,
            emit,
          );
        } catch (err) {
          // 원문 오류는 교사용 상태에만 기록한다.
          return aiFailed(mutate, err, author, pairId, started);
        }
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          if (
            l4.submittedAt ||
            l4.messages.filter((m) => m.mode === "l4-compare" && m.expert === expert && m.role === "student").length !== turns
          )
            throw new Error("대화가 변경되었습니다.");
          l4.messages.push(studentMsg, {
            id: newId("m-"),
            mode: "l4-compare",
            expert,
            role: "expert",
            text: reply.text,
            at: now(),
            ...(reply.mock ? { mock: true } : {}),
            ...(reply.model ? { model: reply.model } : {}),
          });
          l4.updatedAt = now();
          logEvent(d, author, "l4.chat", { expert, pair: pairId });
          recordAi(d, { ok: true, mode: aiMode(), model: reply.model, where: "l4", ms: Date.now() - started });
        });
        break;
      }
      case "review": {
        const expert = nextReviewer(current);
        if (!expert) {
          return jsonError(
            current.ranking.length !== 3 ? "원인 연결 단계에서 관점 순위를 먼저 정해 주세요." : "두 전문가의 검토를 모두 받았습니다.",
            409,
          );
        }
        if (body.expert && body.expert !== expert) return jsonError("순서대로 검토를 받아 주세요.", 409);
        const draft = current.draft.trim();
        if (draft.length < 30) return jsonError("초안을 30자 이상 쓴 뒤에 보여 주세요.");
        const author = members.includes(str(body.author, 20)) ? str(body.author, 20) : undefined;
        let reply: ExpertReply;
        const started = Date.now();
        try {
          reply = await expertDraftReview({ expert, l3: db.l3[pairId], question: current.question, sources: db.sources }, draft, emit);
        } catch (err) {
          // 원문 오류는 교사용 상태에만 기록한다.
          return aiFailed(mutate, err, author ?? actor, pairId, started);
        }
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          if (l4.submittedAt || nextReviewer(l4) !== expert || l4.draft.trim() !== draft) throw new Error("초안이 변경되었습니다.");
          const at = now();
          l4.draftVersions.push({ text: draft, at, reason: "review", reviewer: expert });
          l4.messages.push(
            { id: newId("m-"), mode: "l4-review", expert, role: "student", ...(author ? { author } : {}), text: draft, at },
            {
              id: newId("m-"),
              mode: "l4-review",
              expert,
              role: "expert",
              text: reply.text,
              at: now(),
              ...(reply.mock ? { mock: true } : {}),
              ...(reply.model ? { model: reply.model } : {}),
            },
          );
          l4.updatedAt = now();
          logEvent(d, actor, "l4.review", { expert });
          recordAi(d, { ok: true, mode: aiMode(), model: reply.model, where: "l4", ms: Date.now() - started });
        });
        break;
      }
      case "submit": {
        const draft = current.draft.trim();
        if (draft.length < 30) return jsonError("설명문을 30자 이상 써 주세요.");
        await mutate((d) => {
          const l4 = getL4(d, pairId);
          const at = now();
          l4.finalText = draft;
          l4.submittedAt = at;
          l4.draftVersions.push({ text: draft, at, reason: "submit" });
          logEvent(d, actor, "l4.submit", { length: draft.length });
        });
        break;
      }
      default:
        return jsonError("알 수 없는 요청입니다.");
    }
    return NextResponse.json(view(db, pairId, s.cls));
  });
}

export const GET = withErrors(handleGET);
export const POST = withErrors(handlePOST);
