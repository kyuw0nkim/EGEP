import type { ExpertId, ReviewCheck, ArgumentFieldKey } from "./types";
import type { IconName } from "@/components/Icon";

/** 클라이언트와 서버가 함께 쓰는 고정 문구와 설정 */

export interface ExpertInfo {
  id: ExpertId;
  label: string;
  name: string;
  title: string;
  honorific: string;
  approach: string;
  /** 4차시 프롬프트와 화면에 쓰는 짧은 관점 */
  focus: string;
  /** 3차시 기록이 없을 때 4차시에 보이는 주요 설명 예시 */
  defaultSummary: string;
  /** 3차시 전문가 고르기 화면의 1인칭 관점 문장 */
  perspective: string;
  /** 3차시 대화를 여는 고정 인사 */
  greeting: string;
  icon: IconName;
}

export const EXPERTS: Record<ExpertId, ExpertInfo> = {
  politics: {
    id: "politics",
    label: "정치",
    name: "토마스",
    title: "국제정치부 기자",
    honorific: "기자",
    approach: "외교 결정을 취재하듯 누가 언제 어떤 선택을 했는지 짚고, 기록으로 확인되는 사실과 지도자의 의도에 관한 해석을 구분합니다.",
    focus: "히틀러와 나치 지도부의 전쟁 목표, 외교 판단",
    defaultSummary: "히틀러와 나치 지도부의 결정과 외교 판단이 전쟁으로 이어졌다",
    perspective:
      "히틀러와 나치 지도부의 결정이 전쟁을 불렀다고 생각해요. 다만 처음부터 계획했는지, 기회를 잡아 나갔는지는 학자마다 달라요.",
    greeting:
      "안녕하세요, 국제정치부 기자 토마스예요. 저는 히틀러와 나치 지도부의 결정이 전쟁을 불렀다고 봐요. 첫 생각을 읽었어요. 어느 지도자의 어떤 결정부터 살펴볼까요?",
    icon: "landmark",
  },
  economy: {
    id: "economy",
    label: "경제",
    name: "제이크",
    title: "경제사 연구자",
    honorific: "연구자",
    approach: "경제사 자료를 비교하며 정책이 무역과 사람들의 생활에 어떤 경로로 영향을 미쳤는지 단계별로 살핍니다.",
    focus: "관세 전쟁, 무역 감소, 경제권 경쟁",
    defaultSummary: "관세 장벽과 경제권 경쟁이 국제 협력을 무너뜨렸다",
    perspective:
      "나라마다 관세 장벽을 쌓자 무역과 협력이 무너졌어요. 독일은 그 틈에 자기 중심의 유럽 경제권을 만들려 했다고 생각해요.",
    greeting:
      "안녕하세요, 경제사 연구자 제이크예요. 저는 관세 장벽과 무역 단절이 나라 사이의 협력을 무너뜨렸다고 봐요. 첫 생각을 읽었어요. 경제와 전쟁의 관계에서 무엇이 궁금한가요?",
    icon: "chart",
  },
  society: {
    id: "society",
    label: "사회문화",
    name: "제인",
    title: "역사 다큐멘터리 PD",
    honorific: "PD",
    approach: "다큐멘터리에 담을 자료를 고르듯 공식 선전과 개인의 기록을 대조하고, 누구의 목소리가 빠졌는지 살핍니다.",
    focus: "청소년 조직과 교육, 선전, 사람들의 동의와 침묵",
    defaultSummary: "교육과 선전으로 길러진 세대와 사람들의 동의, 침묵이 전쟁을 가능하게 했다",
    perspective:
      "나치는 어릴 때부터 청소년을 전쟁에 나설 세대로 길렀어요. 많은 사람이 따르거나 침묵했기에 전쟁이 가능했다고 생각해요.",
    greeting:
      "안녕하세요, 역사 다큐멘터리 PD 제인이에요. 저는 보통 사람들이 왜 따르거나 침묵했는지에 주목해요. 첫 생각을 읽었어요. 당시 청소년들의 이야기를 담는다면 누구의 목소리부터 듣고 싶나요?",
    icon: "users",
  },
};

/** 1차시와 5차시에서 똑같이 쓰는 질문 문구 (사전, 사후 비교를 위해 바꾸지 않음) */
export const MODERN_WAR_QUESTION = "현대 전쟁은 왜 일어날까?";

/** 5차시 논설문 작성 안내 (서론, 본론, 결론) */
export const ESSAY_GUIDE: { part: string; text: string }[] = [
  { part: "서론", text: "글의 주제와 함께 무엇을 주장할 것인지 밝히기" },
  { part: "본론", text: "주장하고자 하는 근거를 서술하기" },
  { part: "결론", text: "본론을 요약하고 본인의 최종 생각을 정리하며 마무리하기" },
];
export const MODERN_WAR_PROMPT =
  "지금 여러분이 생각하는 현대 전쟁의 원인을 설명하고, 그렇게 생각하는 이유를 구체적으로 작성해 보세요.";
export const MODERN_WAR_PLACEHOLDER = "현대 전쟁이 일어나는 원인에 대한 자신의 생각을 작성하세요.";

export const WW2_QUESTION = "제2차 세계대전은 왜 일어났을까?";

/** 4차시 고정 안내 문구 (AI가 아니라 화면에 늘 같은 문구로 보임) */
export const L4_GUIDE = {
  compare:
    "대공황이 전쟁의 주요 원인이라는 설명만으로 전쟁의 발발을 충분히 설명할 수 있을까요? 다른 전문가의 의견을 참고해 보세요.",
  compareExample: "경제적 위기만으로 독일의 팽창정책을 설명할 수 있을까요?",
  link: "왜 이 두 요인을 연결했나요? 이러한 관계를 뒷받침하는 역사적 근거는 무엇인가요?",
  writingIntro:
    "정치, 경제, 사회문화적 원인을 반드시 같은 비중으로 다룰 필요는 없습니다. 역사적 근거에 따라 중요성을 판단하고, 서로 연결된 원인이 있다면 그 관계를 설명해 보세요.",
  writingCheck: "우리가 제시한 원인에 근거가 있는가? 다른 해석도 가능한가? 여러 원인의 관계를 설명했는가?",
  writingPlaceholder: "우리는 제2차 세계대전이 일어난 원인을 …라고 설명할 수 있다고 생각한다. 그 이유는 …",
};

/** 3차시 학생 화면 단계 */
export const L3_STEPS = ["첫 생각", "전문가 고르기", "대화", "한 줄 정리", "제출"];

/** 3차시 고정 안내 문구 */
export const L3_GUIDE = {
  firstThoughtPrompt: "지금 내가 생각하는 제2차 세계대전의 원인을 쓰고, 그렇게 생각하는 이유도 함께 써 보세요.",
  firstThoughtPlaceholder: "나는 제2차 세계대전이 …때문에 일어났다고 생각한다. 그 이유는 …",
  chooseIntro: "세 전문가는 같은 질문을 서로 다르게 설명해요. 한 명씩 만나 대화하고, 대화가 끝나면 한 줄로 정리하세요.",
  chatHint: "궁금한 것을 자유롭게 질문하세요. 답 아래에 사료 출처가 있으면 자료 이름을 눌러 요약을 볼 수 있어요.",
  summaryStem: "이 전문가는 전쟁의 원인을 …으로 설명한다.",
  refusal: "이 질문은 선생님과 함께 이야기해 보세요.",
};

export const L4_STEPS = ["이어가기", "관점 비교", "원인 연결", "공동 글쓰기", "Wrap-up"];

export const ARGUMENT_FIELDS: { key: ArgumentFieldKey; label: string; hint: string; rows: number }[] = [
  {
    key: "argument",
    label: "논설문",
    hint: "현대 전쟁은 왜 일어나는지, 나의 설명을 근거와 함께 써 보세요. 서론, 본론, 결론이 드러나게 씁니다.",
    rows: 8,
  },
  { key: "claim", label: "핵심 주장", hint: "나의 핵심 주장을 한두 문장으로 정리하세요.", rows: 2 },
  { key: "counter", label: "검토한 다른 견해", hint: "전쟁의 원인을 나와 다르게 설명하는 해석이나 반대 의견은 무엇일까요?", rows: 3 },
  {
    key: "response",
    label: "근거를 활용한 반론",
    hint: "그 견해에 대해 나는 어떤 근거를 통해 비판할 수 있나요? 그 관점도 일리가 있다면 근거를 밝혀 인정해도 됩니다.",
    rows: 3,
  },
];

export const REVIEW_CHECKS: { key: ReviewCheck; label: string }[] = [
  { key: "newPerspective", label: "새 관점 언급" },
  { key: "causal", label: "원인 간 관계 설명" },
  { key: "otherInterpretation", label: "다른 해석 인정" },
  { key: "evidence", label: "근거 제시" },
];

/** "1-01" → "01" (반 번호를 뗀 조 이름) */
export function shortId(id: string) {
  return id.includes("-") ? id.slice(id.indexOf("-") + 1) : id;
}

export const LESSON_TITLES: Record<number, string> = {
  0: "대기",
  1: "1, 2차시 사전 글쓰기와 배경지식",
  2: "2차시 배경지식 확인",
  3: "3차시 전문가 대화",
  4: "4차시 공동 탐구",
  5: "5차시 사후 탐구",
};
