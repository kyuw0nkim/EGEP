export type ExpertId = "politics" | "economy" | "society";
export const EXPERT_IDS: ExpertId[] = ["politics", "economy", "society"];

/** 0 = 대기(진행 차시 없음) */
export type LessonNo = 0 | 1 | 2 | 3 | 4 | 5;

export interface Student {
  code: string; // 학번(학년, 반, 번호), 예: 2101
  cls: string; // 반 id, 예: "1"
  pair: string; // 2인 조 id (반 안에서 유일하도록 반 번호를 붙임), 예: "1-01"
}

export interface Pair {
  id: string; // "1-01"
  cls: string;
}

export interface ClassRoom {
  id: string; // "1"
  name: string; // "2학년 1반"
}

export interface Source {
  id: string; // 사료 번호, 예: P-01
  title: string;
  expert: ExpertId | "";
  citation: string;
  body: string;
}

export interface Factor {
  id: string;
  label: string;
  category: ExpertId;
}

/** 모든 반에 똑같이 쓰는 설정 */
export interface Settings {
  /** 3차시 전문가별 최대 질문 수 (학생 한 명 기준) */
  l3MaxTurns: number;
  /** 4차시 전문가별 최대 질문 턴 */
  l4MaxTurns: number;
  /** 5차시 개인 응답 제출 후 학생에게 1차시 응답을 보여줄지 */
  l5ShowPreAfterSubmit: boolean;
}

/** 반마다 따로 진행하는 설정 */
export interface ClassSettings {
  /** 1이면 1, 2차시를 한 시간에 함께 연다 */
  activeLesson: LessonNo;
  /** 4차시 설명문 게시판을 학생에게 공개 */
  boardPublished: boolean;
  /** 5차시 개인 사례 논설문 단계 열림 */
  l5CaseOpen: boolean;
  /** 5차시 개인 사후 응답 마감 */
  l5IndividualClosed: boolean;
}

export interface Writing {
  text: string;
  updatedAt: string;
  submittedAt?: string;
}

export interface L2Response {
  answers: Record<string, string>;
  updatedAt: string;
  submittedAt?: string;
}

/** 학생이 쓴 글 한 칸 (3차시 첫 생각, 한 줄 정리) */
export interface L3Text {
  text: string;
  updatedAt: string;
}

/** 근거 카드를 열고 닫은 기록 */
export interface CardView {
  at: string;
  /** 이 화면에 입장한 학번 (기기) */
  viewer: string;
  /** 그때 '지금 입력하는 사람'으로 고른 학번 */
  author?: string;
  expert: ExpertId;
  cardId: string;
  /** 카드가 붙어 있던 전문가 답 */
  messageId?: string;
  action: "open" | "close";
  /** 닫을 때: 펼쳐 두었던 시간(밀리초) */
  ms?: number;
}

/** 3차시 학생 한 명의 기록. 3차시는 1인 학습이라 첫 생각, 대화, 카드 열람, 정리, 제출이 모두 학생별이다. */
export interface L3Student {
  firstThought?: L3Text;
  summaries: Partial<Record<ExpertId, L3Text>>;
  /** 세 전문가와 나눈 대화 전체 */
  messages: ChatMessage[];
  /** 근거 카드 열람 기록 */
  cardViews: CardView[];
  /** 학생 화면 단계: 1 첫 생각, 2 전문가 고르기, 3 대화, 4 한 줄 정리, 5 제출 */
  step?: number;
  /** 지금 만나고 있는 전문가 */
  expert?: ExpertId;
  startedAt: string;
  updatedAt: string;
  submittedAt?: string;
}

/**
 * 4차시가 불러오는 3차시 조 기록. 짝 두 사람의 3차시 기록(l3Students)에서 다시 만든다.
 * 3차시를 하지 않은 조는 교사가 firstThought, summaries를 직접 넣을 수 있다.
 */
export interface L3Pair {
  firstThought: string;
  summaries: Partial<Record<ExpertId, string>>;
  visited: ExpertId[];
  demo?: boolean;
  /** 교사가 수업 설정 화면에서 세 칸을 직접 고침 (4차시는 학생별 기록 대신 이 세 칸을 보여 준다) */
  manual?: boolean;
  /** 학생별 첫 생각 (학번 → 글) */
  firstThoughts?: Record<string, L3Text>;
  /** 학생별 전문가 한 줄 정리 (학번 → 전문가 → 글) */
  summariesBy?: Record<string, Partial<Record<ExpertId, L3Text>>>;
  updatedAt?: string;
}

export type ChatMode = "l3-chat" | "l4-compare" | "l4-review";

export interface ChatMessage {
  id: string;
  mode: ChatMode;
  expert: ExpertId;
  role: "student" | "expert";
  /** 학생 발화일 때 입력한 학번 */
  author?: string;
  text: string;
  at: string;
  mock?: boolean;
  /** 실제 AI 응답일 때 답한 모델 */
  model?: string;
  /** 3차시: 답에 붙은 근거 카드 번호 (이 전문가의 카드로 확인된 것) */
  cards?: string[];
  /** 3차시: 카드 목록에 없거나 다른 전문가의 카드 번호 */
  unknownCards?: string[];
  /** 3차시: 모델이 답을 거절해 고정 문구를 보여 준 답 */
  refused?: boolean;
  /** 3차시: 대화를 여는 전문가의 고정 인사 */
  greeting?: boolean;
}

export interface CausalLink {
  id: string;
  a: string; // factor id
  b: string; // factor id
  reason: string;
  at: string;
}

export interface DraftVersion {
  text: string;
  at: string;
  reason: "review" | "submit";
  reviewer?: ExpertId;
}

export interface L4Pair {
  step: number; // 1~5
  question: string;
  comparisonNote: string;
  messages: ChatMessage[];
  links: CausalLink[];
  ranking: ExpertId[]; // 1위 → 3위
  draft: string;
  draftVersions: DraftVersion[];
  reflection: string;
  finalText?: string;
  submittedAt?: string;
  updatedAt: string;
}

/** counter, response는 예전 화면의 칸이다. 이미 저장된 글을 보존하려고 남겨 둔다. */
export type ArgumentFieldKey = "argument" | "claim" | "article" | "counter" | "response";

/** 5차시 사례 논설문 (학생 1인이 쓴다) */
export interface L5Argument {
  fields: Partial<Record<ArgumentFieldKey, string>>;
  updatedAt: string;
  submittedAt?: string;
}

export type ReviewCheck = "newPerspective" | "causal" | "otherInterpretation" | "evidence";

export interface Review {
  checks: Partial<Record<ReviewCheck, boolean>>;
  memo: string;
  updatedAt: string;
}

export interface LogEvent {
  at: string;
  actor: string; // 학번, "pair:1-01", "teacher"
  type: string;
  data?: Record<string, unknown>;
}

/** 마지막 AI 호출 결과 (교사 화면에 보여 준다) */
export interface AiStatus {
  at: string;
  ok: boolean;
  /** claude, gemini, mock */
  mode: string;
  model?: string;
  /** 어디서 부른 것인지: l3, l4, test */
  where: string;
  ms?: number;
  /** 실패했을 때 */
  kind?: string;
  message?: string;
  detail?: string;
}

export interface DB {
  version: 2;
  settings: Settings;
  classes: ClassRoom[];
  classSettings: Record<string, ClassSettings>;
  students: Student[];
  pairs: Pair[];
  sources: Source[];
  factors: Factor[];
  l2Questions: { id: string; text: string }[];
  caseMaterial: { title: string; body: string };
  l1: Record<string, Writing>;
  l2: Record<string, L2Response>;
  l3: Record<string, L3Pair>;
  /** 3차시 학생별 기록 (학번 → 기록) */
  l3Students: Record<string, L3Student>;
  l4: Record<string, L4Pair>;
  l5Individual: Record<string, Writing>;
  l5Arguments: Record<string, L5Argument>;
  reviews: Record<string, Review>;
  events: LogEvent[];
  aiStatus?: AiStatus;
}
