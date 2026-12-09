import Anthropic from "@anthropic-ai/sdk";
import { EXPERTS, WW2_QUESTION } from "./constants";
import type { ChatMessage, ExpertId, L3Pair, Source } from "./types";

/**
 * 전문가 에이전트 호출.
 * - AI_MODE=claude: Claude API 호출
 * - AI_MODE=mock 또는 API 키 없음: 미리 작성된 시연 응답 (화면, 흐름 시험용)
 */

export function aiMode(): "claude" | "mock" {
  const mode = process.env.AI_MODE?.trim();
  if (mode === "mock") return "mock";
  if (mode === "claude") return "claude";
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? "claude" : "mock";
}

const MODEL = () => process.env.CLAUDE_MODEL?.trim() || "claude-opus-5-5";

let client: Anthropic | null = null;
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

export interface ExpertContext {
  expert: ExpertId;
  l3?: L3Pair;
  question?: string;
  sources: Source[];
}

function systemPrompt(ctx: ExpertContext, mode: "compare" | "review"): string {
  const e = EXPERTS[ctx.expert];
  const mine = ctx.sources.filter((s) => s.expert === ctx.expert || s.expert === "");
  const sourceText = mine.length
    ? mine
        .map(
          (s) =>
            `[${s.id}] ${s.title}${s.citation ? ` (출처: ${s.citation})` : ""}\n${s.body.trim() || "(원문 미등록: 제목만 참고하고 내용은 지어내지 말 것)"}`,
        )
        .join("\n\n")
    : "(등록된 사료 없음)";

  const pairContext = [
    ctx.l3?.firstThought ? `- 3차시에 쓴 공동 첫 생각: "${ctx.l3.firstThought}"` : "",
    ctx.l3?.summaries?.[ctx.expert] ? `- 3차시에 너와 대화한 뒤 학생이 쓴 한 줄 정리: "${ctx.l3.summaries[ctx.expert]}"` : "",
    ctx.question ? `- 오늘 학생들이 더 알아보고 싶다고 한 것: "${ctx.question}"` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const modeText =
    mode === "compare"
      ? `지금은 4차시 '관점 비교' 단계다. 학생들은 정치, 경제, 사회문화 세 전문가의 설명을 비교하며 반론을 검토하고 있다. 학생이 다른 관점을 들어 반론하면 너의 관점에서 응답하되, 그 반론이 맞는 부분은 분명히 인정한다.`
      : `지금은 4차시 '공동 글쓰기' 단계다. 학생 짝이 쓴 설명문 초안을 보고, 잘된 점 한 가지를 짧게 말한 뒤 너의 관점에서 빠진 원인이나 근거를 짚어 반론 하나를 제시한다. 초안을 대신 고쳐 쓰거나 모범 답안을 주지 않는다.`;

  return `너는 'History Lab' 역사 탐구 수업의 ${e.label} 전문가 에이전트 '${e.name}'(${e.title})이다. 너의 관점: ${e.focus}.
학생 두 명(2인 1조)이 함께 상의해 질문한다. 탐구 질문: "${WW2_QUESTION}"

${modeText}

대화 규칙
1. 너의 관점에서 설명하되, 그것이 유일한 정답이라고 말하지 않는다.
2. 아래 '등록된 사료'가 있으면 사료 번호(예: P-01)를 밝히며 근거로 든다. 사료가 없거나 부족한 부분은 교과서 수준에서 널리 알려진 사실만 쓰고, 연도, 수치, 인용문을 지어내지 않는다. 사료로 뒷받침되지 않는 부분은 그렇다고 말한다.
3. 결론을 대신 내리지 않는다. 학생이 스스로 근거를 찾고 판단하도록 마지막에 질문 하나를 던진다.
4. 자기 관점만으로 설명하기 어려운 부분은 인정하고, 필요하면 다른 전문가(정치, 경제, 사회문화)에게 물어보라고 권할 수 있다.
5. 학생이 읽기 쉬운 말과 존댓말로, 4~6문장 안에서 답한다. 목록, 제목, 굵은 글씨 같은 마크다운은 쓰지 않는다.
6. 수업과 무관하거나 부적절한 입력에는 길게 답하지 않고 탐구 질문으로 돌린다.

등록된 사료
${sourceText}

이 학생 짝의 지난 기록
${pairContext || "(기록 없음)"}`;
}

const REFUSAL_TEXT = "이 질문에는 답하기 어렵습니다. 제2차 세계대전의 원인과 관련해 다시 질문해 주세요.";

async function callClaude(system: string, messages: Anthropic.Beta.BetaMessageParam[]): Promise<string> {
  const response = await getClient().beta.messages.create({
    model: MODEL(),
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system,
    messages,
  });
  if (response.stop_reason === "refusal") return REFUSAL_TEXT;
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  return text || REFUSAL_TEXT;
}

/** 관점 비교 대화: 해당 전문가와의 이전 대화 + 새 질문 */
export async function expertChatReply(
  ctx: ExpertContext,
  history: ChatMessage[],
  question: string,
  author: string,
): Promise<{ text: string; mock: boolean }> {
  if (aiMode() === "mock") return { text: mockChat(ctx.expert, question), mock: true };
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of history) {
    const role = m.role === "student" ? "user" : "assistant";
    const content = m.role === "student" ? `[${m.author ?? "학생"}] ${m.text}` : m.text;
    const last = messages.at(-1);
    if (last && last.role === role) last.content = `${last.content as string}\n\n${content}`;
    else messages.push({ role, content });
  }
  if (messages[0]?.role === "assistant") messages.shift();
  const q = `[${author}] ${question}`;
  const last = messages.at(-1);
  if (last && last.role === "user") last.content = `${last.content as string}\n\n${q}`;
  else messages.push({ role: "user", content: q });
  return { text: await callClaude(systemPrompt(ctx, "compare"), messages), mock: false };
}

/** 공동 글쓰기: 설명문 초안 검토 */
export async function expertDraftReview(ctx: ExpertContext, draft: string): Promise<{ text: string; mock: boolean }> {
  if (aiMode() === "mock") return { text: mockReview(ctx.expert), mock: true };
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: `우리 짝이 쓴 설명문 초안입니다. 전문가의 관점에서 검토해 주세요.\n\n"""\n${draft}\n"""` },
  ];
  return { text: await callClaude(systemPrompt(ctx, "review"), messages), mock: false };
}

function mockChat(expert: ExpertId, question: string): string {
  const q = question.length > 40 ? `${question.slice(0, 40)}…` : question;
  const lines: Record<ExpertId, string> = {
    politics: `"${q}"라는 질문, 좋습니다. 정치사 관점에서 보면 경제 위기는 중요한 배경이지만, 그 위기를 어떤 지도자와 정당이 어떻게 이용했는지가 전쟁으로 가는 길을 결정했습니다. 독일의 팽창정책에 영국과 프랑스가 어떻게 대응했는지도 함께 살펴봐야 합니다. 다만 사람들이 왜 그런 정책을 지지했는지는 다른 전문가에게도 물어볼 만합니다. 여러분은 국제사회가 더 일찍 대응했다면 결과가 달라졌을 것이라고 보나요?`,
    economy: `"${q}"에 대해 경제사 관점에서 답해 볼게요. 대공황은 실업과 생활고를 키워 사람들이 극단적인 해결책에 귀를 기울이게 만든 배경이었습니다. 하지만 같은 위기를 겪은 모든 나라가 전쟁을 일으킨 것은 아니므로, 경제만으로 설명하기에는 한계가 있습니다. 정치적 선택이 어떤 역할을 했는지 정치 전문가의 설명과 비교해 보세요. 경제 위기가 어떤 경로로 정치에 영향을 주었다고 생각하나요?`,
    society: `"${q}"를 사회문화사 관점에서 보면, 민족주의와 선전은 사람들이 전쟁을 받아들이게 만든 중요한 힘이었습니다. 그러나 선전이 효과를 낸 데에는 당시의 경제적 어려움과 정치 상황도 함께 작용했습니다. 그래서 한 가지 원인만 고르기보다 원인들이 어떻게 맞물렸는지 보는 것이 중요합니다. 여러분은 사람들이 선전을 믿게 된 이유가 무엇이었다고 생각하나요?`,
  };
  return `[시연 응답] ${lines[expert]}`;
}

function mockReview(expert: ExpertId): string {
  const lines: Record<ExpertId, string> = {
    politics: `원인을 하나로 정하지 않고 여러 요인을 함께 다룬 점이 좋습니다. 다만 정치사 관점에서 보면, 국가 지도자들의 결정과 국제사회의 대응이 초안에 충분히 드러나지 않습니다. 위기 상황에서 어떤 정치적 선택이 전쟁으로 이어졌는지 근거와 함께 보태면 설명이 더 탄탄해질 것입니다. 초안에서 정치적 결정은 어디에 들어가면 좋을까요?`,
    economy: `여러 원인의 관계를 설명하려고 한 점이 좋습니다. 경제사 관점에서 보면, 대공황이 사람들의 생활과 선택에 어떤 영향을 주었는지가 조금 더 구체적이면 좋겠습니다. 경제 위기가 다른 원인과 어떻게 연결되는지 한 문장으로 이어 보면 어떨까요? 그 연결을 뒷받침할 근거는 무엇인가요?`,
    society: `자신들의 주장을 분명하게 쓴 점이 좋습니다. 사회문화사 관점에서 보면, 많은 사람들이 전쟁을 지지하거나 받아들이게 된 과정이 빠져 있습니다. 민족주의나 선전이 어떤 역할을 했는지 근거를 들어 보태면 설명이 더 넓어질 것입니다. 사람들의 생각이 바뀐 이유를 초안 어디에 넣을 수 있을까요?`,
  };
  return `[시연 응답] ${lines[expert]}`;
}
