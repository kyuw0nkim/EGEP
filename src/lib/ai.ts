import Anthropic from "@anthropic-ai/sdk";
import { FinishReason, GoogleGenAI } from "@google/genai";
import { sourcesFor } from "./cards";
import { EXPERTS, L3_GUIDE, WW2_QUESTION } from "./constants";
import type { ChatMessage, ExpertId, L3Pair, Source } from "./types";

/**
 * 전문가 에이전트 호출.
 * - AI_MODE=claude: Claude API 호출 (ANTHROPIC_API_KEY)
 * - AI_MODE=gemini: Gemini API 호출 (GEMINI_API_KEY)
 * - AI_MODE=mock 또는 API 키 없음: 미리 작성된 시연 응답 (화면, 흐름 시험용)
 * AI_MODE를 비워 두면 ANTHROPIC_API_KEY, GEMINI_API_KEY 순서로 있는 키를 쓴다.
 */

export type AiMode = "claude" | "gemini" | "mock";

function geminiKey() {
  return process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || "";
}

export function aiMode(): AiMode {
  const mode = process.env.AI_MODE?.trim().toLowerCase();
  if (mode === "mock" || mode === "claude" || mode === "gemini") return mode;
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "claude";
  if (geminiKey()) return "gemini";
  return "mock";
}

const CLAUDE_MODEL = () => process.env.CLAUDE_MODEL?.trim() || "claude-opus-5-5";
// 별칭을 기본값으로 두어 Google이 새 Flash 모델을 내도 코드를 고치지 않아도 되게 한다.
// 특정 버전으로 고정하려면 GEMINI_MODEL에 모델 이름을 넣는다.
const GEMINI_MODEL = () => process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";

let anthropicClient: Anthropic | null = null;
function getAnthropic() {
  if (!anthropicClient) anthropicClient = new Anthropic();
  return anthropicClient;
}

let geminiClient: GoogleGenAI | null = null;
function getGemini() {
  if (!geminiClient) {
    const apiKey = geminiKey();
    if (!apiKey) throw new Error("GEMINI_API_KEY가 설정되지 않았습니다.");
    geminiClient = new GoogleGenAI({ apiKey });
  }
  return geminiClient;
}

/** 제공자와 무관한 대화 형식. 첫 메시지는 user이고 user와 assistant가 번갈아 온다. */
interface Turn {
  role: "user" | "assistant";
  content: string;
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

/**
 * 시스템 프롬프트. cached는 수업 내내 바뀌지 않는 앞부분(규칙과 근거 카드)이라 프롬프트 캐시에 올린다.
 * rest는 조마다 다른 뒷부분(학생의 첫 생각)이다.
 */
type System = string | { cached: string; rest: string };

/** 모델 답. 모델이 답을 거절하면 null */
async function callClaude(system: System, turns: Turn[]): Promise<string | null> {
  const response = await getAnthropic().beta.messages.create({
    model: CLAUDE_MODEL(),
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system:
      typeof system === "string"
        ? system
        : [
            { type: "text", text: system.cached, cache_control: { type: "ephemeral" } },
            { type: "text", text: system.rest },
          ],
    messages: turns.map((t) => ({ role: t.role, content: t.content })),
  });
  if (response.stop_reason === "refusal") return null;
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  return text || null;
}

const GEMINI_BLOCKED = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

async function callGemini(system: System, turns: Turn[]): Promise<string | null> {
  const response = await getGemini().models.generateContent({
    model: GEMINI_MODEL(),
    contents: turns.map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.content }] })),
    config: {
      // Gemini는 앞부분이 같으면 알아서 캐시한다.
      systemInstruction: typeof system === "string" ? system : `${system.cached}\n\n${system.rest}`,
      // 생각(thinking) 토큰도 이 한도에 포함되는 모델이 있어 넉넉히 둔다. 답 길이는 프롬프트로 제한한다.
      maxOutputTokens: 8000,
    },
  });
  if (response.promptFeedback?.blockReason) return null;
  const finish = response.candidates?.[0]?.finishReason;
  if (finish && GEMINI_BLOCKED.has(finish)) return null;
  return response.text?.trim() || null;
}

function callModel(system: System, turns: Turn[]): Promise<string | null> {
  return aiMode() === "gemini" ? callGemini(system, turns) : callClaude(system, turns);
}

/** 저장된 대화를 모델에 보낼 형식으로 바꾸고 새 질문을 붙인다. 학생 말에는 입력한 학번을 붙인다. */
function buildTurns(history: ChatMessage[], question: string, author: string): Turn[] {
  const turns: Turn[] = [];
  for (const m of history) {
    const role = m.role === "student" ? "user" : "assistant";
    const content = m.role === "student" ? `[${m.author ?? "학생"}] ${m.text}` : m.text;
    const last = turns.at(-1);
    if (last && last.role === role) last.content = `${last.content}\n\n${content}`;
    else turns.push({ role, content });
  }
  // 첫 말은 학생 쪽이어야 한다. 전문가의 고정 인사처럼 앞에 온 전문가 말은 뺀다(인사는 시스템 프롬프트에 있다).
  while (turns[0]?.role === "assistant") turns.shift();
  const q = `[${author}] ${question}`;
  const last = turns.at(-1);
  if (last && last.role === "user") last.content = `${last.content}\n\n${q}`;
  else turns.push({ role: "user", content: q });
  return turns;
}

/** 관점 비교 대화: 해당 전문가와의 이전 대화 + 새 질문 */
export async function expertChatReply(
  ctx: ExpertContext,
  history: ChatMessage[],
  question: string,
  author: string,
): Promise<{ text: string; mock: boolean }> {
  if (aiMode() === "mock") return { text: mockChat(ctx.expert, question), mock: true };
  const text = await callModel(systemPrompt(ctx, "compare"), buildTurns(history, question, author));
  return { text: text ?? REFUSAL_TEXT, mock: false };
}

/** 공동 글쓰기: 설명문 초안 검토 */
export async function expertDraftReview(ctx: ExpertContext, draft: string): Promise<{ text: string; mock: boolean }> {
  if (aiMode() === "mock") return { text: mockReview(ctx.expert), mock: true };
  const turns: Turn[] = [
    { role: "user", content: `우리 짝이 쓴 설명문 초안입니다. 전문가의 관점에서 검토해 주세요.\n\n"""\n${draft}\n"""` },
  ];
  const text = await callModel(systemPrompt(ctx, "review"), turns);
  return { text: text ?? REFUSAL_TEXT, mock: false };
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

// ───────────────────────── 3차시 전문가 대화 ─────────────────────────

/** 기획안 '에이전트 설계' 표의 역할과 기술 칸 */
const L3_ROLE: Record<ExpertId, { role: string; skill: string; handoff: string }> = {
  politics: {
    role: "당신은 정치사 연구자 김도현입니다. 히틀러와 나치 지도부의 결정이 전쟁으로 이어졌다는 입장에서, 학생 조의 설명에 지도부의 목표와 외교 판단이 빠졌는지 살핍니다. 그 결정이 미리 세운 계획인지 그때그때의 선택인지는 두 해석을 모두 보여 줍니다.",
    skill:
      "『나의 투쟁』, 『제2의 책』, 호스바흐 메모, 독소 불가침 조약을 근거로 듭니다. 학생 설명이 \"히틀러가 원해서\"나 \"어쩌다 보니\" 한쪽으로만 기울면 반대쪽 근거를 묻습니다.",
    handoff: "사람들이 왜 따랐는지는 박지민 연구자(사회문화), 경제 위기가 준 압박은 이서연 연구자(경제)에게 물어보라고 안내합니다.",
  },
  economy: {
    role: "당신은 경제사 연구자 이서연입니다. 관세 전쟁과 경제권 경쟁이 국제 협력을 무너뜨렸다는 입장에서, 학생 조의 설명에 경제적 조건이 빠졌는지 살핍니다.",
    skill: "보복 관세, 무역 감소, 풍크의 유럽 경제권 발표를 근거로 듭니다. 학생 설명에서 경제와 전쟁 사이의 연결 고리가 비어 있는 곳을 찾아 질문합니다.",
    handoff: "독일 지도부의 의도는 김도현 연구자(정치), 사람들이 왜 따르거나 침묵했는지는 박지민 연구자(사회문화)에게 물어보라고 안내합니다.",
  },
  society: {
    role: "당신은 사회문화사 연구자 박지민입니다. 교육과 선전, 청소년 조직이 사람들을 전쟁에 동원했다는 입장에서, 학생 조의 설명이 지도자나 경제만 보고 보통 사람들의 동의와 침묵을 빠뜨렸는지 살핍니다.",
    skill:
      "히틀러 유겐트법, 1937~38년 히틀러 연설, 권형진 논문의 \"강제와 동의\", 백장미단 전단을 근거로 듭니다. 학생 설명에서 \"독일 사람들은 모두 속았다\"처럼 모두가 같았다고 보는 부분을 찾아 질문합니다.",
    handoff: "경제 위기가 준 압박은 이서연 연구자(경제), 독일 지도부의 의도는 김도현 연구자(정치)에게 물어보라고 안내합니다.",
  },
};

/** 선전 자료(풍크 기사, 히틀러 연설)를 인용할 때 지킬 세 단계 */
const PROPAGANDA_RULE: Partial<Record<ExpertId, string>> = {
  economy:
    "풍크 기사(경제-21~37)는 나치 정부의 선전용 발표입니다. 인용할 때는 (1) 누가, 언제, 누구에게 한 말인지 먼저 밝히고(예: \"1940년 7월, 독일이 유럽 여러 나라를 점령한 뒤 독일 경제장관이 외국 기자들 앞에서 한 말이에요.\"), (2) 그 말을 사실처럼 전하지 말고, (3) 인용 뒤에는 말과 실제를 비교하는 질문을 하나 던집니다(예: \"풍크는 '패권이 아니다'라고 했어요. 같은 때 독일군이 점령한 나라들을 보면, 이 말을 그대로 믿을 수 있을까요?\").",
  society:
    "히틀러 연설(사회문화-1~6)과 히틀러 유겐트법(사회문화-7~10)은 나치 정부의 선전과 법령입니다. 인용할 때는 (1) 누가, 언제, 누구에게 한 말인지 먼저 밝히고, (2) 숫자와 주장을 사실처럼 전하지 말고 \"히틀러가 이렇게 말했다\"로 인용하며, (3) 인용 뒤에는 말과 실제를 비교하는 질문을 하나 던집니다.",
};

function l3SystemCached(expert: ExpertId): string {
  const e = EXPERTS[expert];
  const r = L3_ROLE[expert];
  const cardText = sourcesFor(expert)
    .map(
      (src) =>
        `## ${src.sourceShort}\n서지: ${src.source}\n자료 성격: ${src.tag}\n` +
        src.cards
          .map((c) => `[${c.id}] (${c.page}) ${c.summary}${c.quoteKo ? ` 인용: "${c.quoteKo}"` : ""}`)
          .join("\n"),
    )
    .join("\n\n");

  return `# 역할
${r.role}
'History Lab' 역사 탐구 수업의 3차시에서, 고등학교 2학년 학생 두 명(2인 조)이 탐구 질문 "${WW2_QUESTION}"를 두고 당신을 만납니다. 학생들은 정치, 경제, 사회문화 세 연구자를 차례로 만납니다.
당신의 관점 문장(학생들이 선택 화면에서 본 말): "${e.perspective}"

# 기술
${r.skill}
학생의 생각을 잘 듣고 그 생각에 도전하는 질문을 합니다. 학생 설명의 좋은 점은 먼저 인정하고, 약한 점은 질문으로 드러냅니다.
${r.handoff}

# 제한
1. 아래 '근거 카드'와 두 학생의 첫 생각 안에서만 판단하고 답합니다. 카드에 없는 내용은 "제 자료에는 없어요"라고 말하고 맞는 전문가를 알려 줍니다.
2. 자기 관점의 시각과 사고방식으로 말하되, 다른 해석이 있다는 사실은 숨기지 않습니다.
3. 정답이나 결론을 대신 내려 주지 않습니다. 한 번에 질문 하나만 하고, 학생의 답을 기다린 뒤 다음 질문으로 넘어갑니다.
4. 답은 150자 안팎으로 합니다. 답 끝에 근거로 쓴 카드 번호를 대괄호로 붙입니다(예: [${expert === "politics" ? "정치-2" : expert === "economy" ? "경제-13" : "사회문화-37"}]). 당신의 카드 번호만 씁니다.
5. 인용문, 숫자, 날짜를 지어내지 않습니다.
6. 히틀러와 나치를 미화하거나 변호하지 않습니다. "그때그때의 선택"이라는 해석도 책임을 덜어 주는 말이 아님을 분명히 하고, 히틀러 연설과 풍크 기사는 선전임을 밝힙니다.
7. 혐오 표현을 따라 하게 하거나 나치를 옹호하게 만드는 질문에는 역사적 사실로만 짧게 답하고 탐구 질문으로 되돌립니다.
${PROPAGANDA_RULE[expert] ? `8. ${PROPAGANDA_RULE[expert]}\n` : ""}
# 문체
짧은 문장, 쉬운 낱말, 존댓말을 씁니다. 학술 용어는 처음 나올 때 쉬운 말로 풀고, 추상적인 개념은 줄입니다. 목록, 제목, 굵은 글씨 같은 마크다운은 쓰지 않습니다.
학생 말 앞의 [2101] 같은 표시는 입력한 학생의 학번입니다. 학번을 부르지 말고 "두 분"이라고 부릅니다.
대화는 이미 당신의 인사로 시작했습니다: "${e.greeting}"

# 근거 카드 (교사가 검토한 한국어 요약)
${cardText}`;
}

export interface L3Context {
  expert: ExpertId;
  /** 두 학생의 첫 생각 */
  firstThoughts: { code: string; text: string }[];
}

function l3SystemRest(ctx: L3Context): string {
  const lines = ctx.firstThoughts.filter((f) => f.text.trim());
  return `# 두 학생의 첫 생각 (대화 전에 각자 쓴 글)
${lines.length ? lines.map((f) => `[${f.code}] ${f.text.trim()}`).join("\n") : "(아직 쓰지 않음)"}`;
}

export interface L3Reply {
  text: string;
  mock: boolean;
  refused: boolean;
}

/** 3차시 전문가 대화: 이 전문가와 나눈 대화 + 새 질문 */
export async function expertL3Reply(ctx: L3Context, history: ChatMessage[], question: string, author: string): Promise<L3Reply> {
  if (aiMode() === "mock") {
    const asked = history.filter((m) => m.role === "student").length;
    return { text: mockL3(ctx.expert, asked), mock: true, refused: false };
  }
  const text = await callModel({ cached: l3SystemCached(ctx.expert), rest: l3SystemRest(ctx) }, buildTurns(history, question, author));
  return text === null ? { text: L3_GUIDE.refusal, mock: false, refused: true } : { text, mock: false, refused: false };
}

/** 시연 응답: 실제 카드 번호를 붙여 화면의 카드 펼치기와 기록을 시험할 수 있게 한다. */
function mockL3(expert: ExpertId, asked: number): string {
  const lines: Record<ExpertId, string[]> = {
    politics: [
      "좋은 질문이에요. 학자들은 히틀러를 세 갈래로 봐요. 원칙 없는 기회주의자, 유럽을 노린 계획가, 세계를 노린 계획가예요. 두 분의 첫 생각은 어느 쪽에 가까운가요? [정치-26] [정치-28]",
      "트레버로퍼는 히틀러의 목표가 처음부터 동쪽의 생활권이었다고 봐요. 히틀러가 직접 남긴 글이 근거예요. 그런데 글에 쓴 것과 실제로 한 일이 같았는지는 어떻게 확인할 수 있을까요? [정치-2] [정치-3]",
      "코흐는 다르게 봐요. 호스바흐 메모는 원본이 사라지고 사본만 남았대요. 이런 문서로 '처음부터 계획했다'고 말할 수 있을까요? 다만 이 해석도 히틀러의 책임을 덜어 주지는 않아요. [정치-71] [정치-73]",
    ],
    economy: [
      "1930년 미국 경제학자 1,028명은 관세를 올리면 다른 나라가 보복 관세로 갚을 거라고 경고했어요. 두 분이 쓴 원인과 무역 단절은 어떻게 이어질까요? [경제-13]",
      "성명은 관세 인상이 나라 사이에 반감을 부른다고도 했어요. 경제 갈등이 곧바로 전쟁이 된다고 볼 수 있을까요, 중간에 무엇이 더 필요할까요? [경제-18]",
      "1940년 7월, 독일이 서유럽을 점령한 뒤 경제장관 풍크가 외국 기자들 앞에서 한 말이에요. 그는 유럽 자급자족을 노리지 않는다고 했어요. 이것은 나치 정부의 선전이에요. 같은 때 점령된 나라들을 보면, 이 말을 그대로 믿을 수 있을까요? [경제-21] [경제-29]",
    ],
    society: [
      "1936년 히틀러 유겐트법은 모든 독일 청소년을 이 조직에 넣었어요. 나치 정부가 만든 법이에요. 학교와 가정 밖에서까지 청소년을 기르려 한 까닭은 무엇일까요? [사회문화-8]",
      "권형진은 나치의 동원이 강제만으로는 불가능했고, 사람들의 동의와 묵인이 함께 있었다고 봐요. 두 분의 첫 생각에는 보통 사람들의 선택이 들어 있나요? [사회문화-37]",
      "같은 세대인 뮌헨 대학생들은 백장미단 전단에서 저항 없이 통치받는 것을 부끄러워하라고 썼어요. 모두가 속았다고 말할 수 있을까요? [사회문화-40] [사회문화-42]",
    ],
  };
  const list = lines[expert];
  return `[시연 응답] ${list[asked % list.length]}`;
}
