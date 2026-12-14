import { NextResponse } from "next/server";
import { replyStream } from "@/lib/stream";
import { jsonError, lessonSession } from "@/lib/auth";
import { readJson, lessonOpen, str } from "@/lib/api";
import { aiMode, expertL3Reply, explainAiError, type L3Reply } from "@/lib/ai";
import { cardInfo, getCard, parseCitations, type CardInfo } from "@/lib/cards";
import { EXPERTS } from "@/lib/constants";
import { classSettings, getL3, logEvent, newId, now, pairMembers, recordAi, syncL3Legacy } from "@/lib/db";
import { l3Participants, l3Ready } from "@/lib/logic";
import { EXPERT_IDS, type ChatMessage, type DB, type ExpertId, type L3Pair } from "@/lib/types";

export const dynamic = "force-dynamic";
// 전문가(AI) 응답을 기다리는 동안 서버리스 함수가 끊기지 않도록 한다.
export const maxDuration = 60;

const isExpert = (v: unknown): v is ExpertId => typeof v === "string" && (EXPERT_IDS as string[]).includes(v);

/** 시연 기록은 학생에게 보이지 않는다(3차시를 실제로 하면 새로 시작). */
function realL3(db: DB, pairId: string): L3Pair | null {
  const l3 = db.l3[pairId];
  return l3 && !l3.demo ? l3 : null;
}

function view(db: DB, pairId: string, code: string) {
  const l3 = realL3(db, pairId);
  // 대화에 인용된 카드만 보낸다.
  const cards: Record<string, CardInfo> = {};
  for (const m of l3?.messages ?? []) {
    for (const id of m.cards ?? []) {
      const c = getCard(id);
      if (c) cards[id] = cardInfo(c);
    }
  }
  return {
    pairId,
    me: code,
    members: pairMembers(db, pairId),
    l3,
    cards,
    maxTurns: db.settings.l3MaxTurns,
    aiMode: aiMode(),
  };
}

export async function GET() {
  const session = await lessonSession();
  if (!session) return jsonError("학번으로 다시 입장해 주세요.", 401);
  const { db, student: s } = session;
  return NextResponse.json(view(db, s.pair, s.code));
}

export async function POST(req: Request) {
  const session = await lessonSession();
  if (!session) return jsonError("학번으로 다시 입장해 주세요.", 401);
  const { db, student: s } = session;
  const { mutate } = session;
  if (!lessonOpen(classSettings(db, s.cls).activeLesson, 3)) return jsonError("진행 중인 차시가 아닙니다.", 403);
  const body = await readJson(req);
  const action = str(body.action, 30);
  const pairId = s.pair;
  const members = pairMembers(db, pairId);
  const current = realL3(db, pairId);
  const messages = current?.messages ?? [];
  const chatStarted = messages.some((m) => m.role === "student");
  const locked = !!current?.submittedAt;
  // 제출한 뒤에도 카드 열람과 화면 이동은 기록한다.
  if (locked && !["cardView", "step"].includes(action))
    return jsonError("이미 제출했습니다. 고칠 것이 있으면 선생님께 말씀해 주세요.", 409);

  // 입력한 학생: 짝 가운데 한 명이어야 한다. 비어 있으면 입장한 학생으로 본다.
  const authorRaw = str(body.author, 20) || s.code;
  const author = members.includes(authorRaw) ? authorRaw : "";

  return replyStream(req, async (emit) => {
    switch (action) {
      case "firstThought": {
        if (!author) return jsonError("쓰는 학생을 골라 주세요.");
        const value = str(body.value, 3000);
        const before = current?.firstThoughts?.[author]?.text.trim() ?? "";
        // 첫 생각은 대화 전의 생각이므로, 대화를 시작한 뒤에는 고칠 수 없다(늦게 온 학생이 처음 쓰는 것은 받는다).
        if (chatStarted && before) return jsonError("전문가와 대화를 시작한 뒤에는 첫 생각을 고칠 수 없습니다.", 409);
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          l3.firstThoughts![author] = { text: value, updatedAt: now() };
          syncL3Legacy(l3, pairMembers(d, pairId));
          logEvent(d, author, "l3.firstThought", { pair: pairId, text: value, afterChat: chatStarted, device: s.code });
        });
        break;
      }
      case "step": {
        const step = Math.min(5, Math.max(1, Number(body.step) || 1));
        const expert = isExpert(body.expert) ? body.expert : undefined;
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          if (l3.step !== step || (expert && l3.expert !== expert)) {
            logEvent(d, s.code, "l3.step", { pair: pairId, step, ...(expert ? { expert } : {}) });
          }
          l3.step = step;
          if (expert) l3.expert = expert;
        });
        break;
      }
      case "openExpert": {
        const expert = body.expert;
        if (!isExpert(expert)) return jsonError("전문가를 골라 주세요.");
        const firsts = Object.values(current?.firstThoughts ?? {}).filter((f) => f.text.trim());
        if (!firsts.length) return jsonError("첫 생각을 먼저 써 주세요.");
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          l3.step = 3;
          l3.expert = expert;
          if (!l3.messages!.some((m) => m.expert === expert)) {
            // 대화는 전문가의 고정 인사로 시작한다.
            l3.messages!.push({
              id: newId("m-"),
              mode: "l3-chat",
              expert,
              role: "expert",
              text: EXPERTS[expert].greeting,
              at: now(),
              greeting: true,
            });
          }
          l3.updatedAt = now();
          logEvent(d, s.code, "l3.expert.open", { pair: pairId, expert });
        });
        break;
      }
      case "chat": {
        const expert = body.expert;
        if (!isExpert(expert)) return jsonError("전문가를 골라 주세요.");
        if (!author) return jsonError("입력하는 학생을 골라 주세요.");
        const text = str(body.text, 1000).trim();
        if (!text) return jsonError("질문을 입력해 주세요.");
        const history = messages.filter((m) => m.expert === expert);
        const asked = history.filter((m) => m.role === "student").length;
        const max = db.settings.l3MaxTurns;
        if (asked >= max) return jsonError(`이 전문가에게는 최대 ${max}번까지 질문할 수 있습니다.`, 409);
        const firstThoughts = members.map((code) => ({ code, text: current?.firstThoughts?.[code]?.text ?? "" }));

        const askedAt = now();
        let reply: L3Reply;
        const started = Date.now();
        try {
          reply = await expertL3Reply({ expert, firstThoughts }, history, text, author, emit);
        } catch (err) {
          // 원문 오류는 교사용 상태에만 기록한다.
          const why = explainAiError(err);
          await mutate((d) => {
            logEvent(d, author, "l3.chat.error", { pair: pairId, expert, text, kind: why.kind, error: why.detail });
            recordAi(
              d,
              {
                ok: false,
                mode: aiMode(),
                where: "l3",
                ms: Date.now() - started,
                kind: why.kind,
                message: why.teacher,
                detail: why.detail,
              },
              author,
            );
          }).catch(() => {});
          return jsonError(why.student, 502);
        }
        const { cards, unknown } = reply.refused ? { cards: [], unknown: [] } : parseCitations(reply.text, expert);
        const studentMsg: ChatMessage = { id: newId("m-"), mode: "l3-chat", expert, role: "student", author, text, at: askedAt };
        const expertMsg: ChatMessage = {
          id: newId("m-"),
          mode: "l3-chat",
          expert,
          role: "expert",
          text: reply.text,
          at: now(),
          cards,
          ...(unknown.length ? { unknownCards: unknown } : {}),
          ...(reply.refused ? { refused: true } : {}),
          ...(reply.mock ? { mock: true } : {}),
          ...(reply.model ? { model: reply.model } : {}),
        };
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          if (l3.submittedAt || l3.messages!.filter((m) => m.expert === expert && m.role === "student").length !== asked)
            throw new Error("대화가 변경되었습니다.");
          l3.messages!.push(studentMsg, expertMsg);
          syncL3Legacy(l3, pairMembers(d, pairId));
          logEvent(d, author, "l3.chat", {
            pair: pairId,
            expert,
            turn: asked + 1,
            question: text,
            answer: reply.text,
            cards,
            ...(unknown.length ? { unknownCards: unknown } : {}),
            noEvidence: !reply.refused && cards.length === 0,
            refused: reply.refused,
            mock: reply.mock,
            model: reply.model,
            ms: Date.now() - started,
            device: s.code,
          });
          recordAi(d, { ok: true, mode: aiMode(), model: reply.model, where: "l3", ms: Date.now() - started });
        });
        break;
      }
      case "summary": {
        const expert = body.expert;
        if (!isExpert(expert)) return jsonError("전문가를 골라 주세요.");
        if (!author) return jsonError("쓰는 학생을 골라 주세요.");
        if (!messages.some((m) => m.expert === expert && m.role === "student")) {
          return jsonError(`${EXPERTS[expert].name} ${EXPERTS[expert].honorific}에게 먼저 질문해 보세요.`, 409);
        }
        const value = str(body.value, 1000);
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          const mine = (l3.summariesBy![author] ??= {});
          mine[expert] = { text: value, updatedAt: now() };
          syncL3Legacy(l3, pairMembers(d, pairId));
          logEvent(d, author, "l3.summary", { pair: pairId, expert, text: value, device: s.code });
        });
        break;
      }
      case "cardView": {
        const cardId = str(body.cardId, 30);
        const card = getCard(cardId);
        if (!card) return jsonError("알 수 없는 카드입니다.");
        const act = body.op === "close" ? "close" : "open";
        const messageId = str(body.messageId, 40) || undefined;
        const ms = act === "close" && Number.isFinite(Number(body.ms)) ? Math.max(0, Math.round(Number(body.ms))) : undefined;
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          l3.cardViews!.push({
            at: now(),
            viewer: s.code,
            ...(author ? { author } : {}),
            expert: card.expert,
            cardId,
            ...(messageId ? { messageId } : {}),
            action: act,
            ...(ms !== undefined ? { ms } : {}),
          });
          logEvent(d, s.code, `l3.card.${act}`, { pair: pairId, cardId, messageId, ...(ms !== undefined ? { ms } : {}) });
        });
        break;
      }
      case "submit": {
        if (!current) return jsonError("아직 시작하지 않았습니다.");
        const problem = l3Ready(current, members);
        if (problem) return jsonError(problem, 409);
        await mutate((d) => {
          const l3 = getL3(d, pairId);
          syncL3Legacy(l3, pairMembers(d, pairId));
          l3.submittedAt = now();
          l3.step = 5;
          logEvent(d, s.code, "l3.submit", {
            pair: pairId,
            participants: l3Participants(l3, members),
            questions: (l3.messages ?? []).filter((m) => m.role === "student").length,
          });
        });
        break;
      }
      default:
        return jsonError("알 수 없는 요청입니다.");
    }
    return NextResponse.json(view(db, pairId, s.code));
  });
}
