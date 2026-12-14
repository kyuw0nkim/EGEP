export type ExpertId = "politics" | "economy" | "society";
export const EXPERT_IDS: ExpertId[] = ["politics", "economy", "society"];

/** 0 = 대기(진행 차시 없음) */
export type LessonNo = 0 | 1 | 2 | 3 | 4 | 5;

export interface Student {
  code: string; // 학번(학년·반·번호), 예: 2101
  cls: string; // 반 id, 예: "1"
  pair: string; // 2인 조 id (반 안에서 유일하도록 반 번호를 붙임), 예: "1-01"
}

export interface Pair {
  id: string; // "1-01"
  cls: string;
  team: string; // 4인 팀 id, 예: "1-A"
}

export interface Team {
  id: string; // "1-A"
  cls: string;
  name: string; // "A팀"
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
  /** 4차시 전문가별 최대 질문 턴 */
  l4MaxTurns: number;
  /** 5차시 개인 응답 제출 후 학생에게 1차시 응답을 보여줄지 */
  l5ShowPreAfterSubmit: boolean;
}

/** 반마다 따로 진행하는 설정 */
export interface ClassSettings {
  /** 1이면 1·2차시를 한 시간에 함께 연다 */
  activeLesson: LessonNo;
  /** 4차시 설명문 게시판을 학생에게 공개 */
  boardPublished: boolean;
  /** 5차시 4인 협력 논증 단계 열림 */
  l5TeamOpen: boolean;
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

/** 3차시 결과(3차시 개발 전까지는 시연 데이터 또는 교사 입력) */
export interface L3Pair {
  firstThought: string;
  summaries: Partial<Record<ExpertId, string>>;
  visited: ExpertId[];
  demo?: boolean;
}

export type ChatMode = "l4-compare" | "l4-review";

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

export type TeamFieldKey = "argument" | "claim" | "counter" | "response";

export interface TeamField {
  text: string;
  updatedAt: string;
  by: string;
}

export interface L5Team {
  fields: Partial<Record<TeamFieldKey, TeamField>>;
  submittedAt?: string;
  submittedBy?: string;
}

export type ReviewCheck = "newPerspective" | "causal" | "otherInterpretation" | "evidence";

export interface Review {
  checks: Partial<Record<ReviewCheck, boolean>>;
  memo: string;
  updatedAt: string;
}

export interface LogEvent {
  at: string;
  actor: string; // 학번, "pair:1-01", "team:1-A", "teacher"
  type: string;
  data?: Record<string, unknown>;
}

export interface DB {
  version: 2;
  settings: Settings;
  classes: ClassRoom[];
  classSettings: Record<string, ClassSettings>;
  students: Student[];
  pairs: Pair[];
  teams: Team[];
  sources: Source[];
  factors: Factor[];
  l2Questions: { id: string; text: string }[];
  caseMaterial: { title: string; body: string };
  l1: Record<string, Writing>;
  l2: Record<string, L2Response>;
  l3: Record<string, L3Pair>;
  l4: Record<string, L4Pair>;
  l5Individual: Record<string, Writing>;
  l5Teams: Record<string, L5Team>;
  reviews: Record<string, Review>;
  events: LogEvent[];
}
