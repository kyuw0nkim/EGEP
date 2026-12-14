import trevorRoper from "../../content/evidence-cards/01-politics-trevor-roper.json";
import hillgruber from "../../content/evidence-cards/02-politics-hillgruber.json";
import koch from "../../content/evidence-cards/03-politics-koch.json";
import broszat from "../../content/evidence-cards/04-politics-broszat.json";
import petition from "../../content/evidence-cards/05-economy-petition.json";
import funk from "../../content/evidence-cards/06-economy-funk.json";
import speeches from "../../content/evidence-cards/07-society-hitler-speeches.json";
import hjLaw from "../../content/evidence-cards/08-society-hj-law.json";
import kwon from "../../content/evidence-cards/09-society-kwon.json";
import whiteRose from "../../content/evidence-cards/10-society-white-rose.json";
import type { ExpertId } from "./types";

/**
 * 3차시 근거 카드 (content/evidence-cards). 에이전트는 이 카드 안에서만 답하고 카드 번호를 붙인다.
 * 학생 화면에는 인용한 카드의 번호, 자료 이름, 자료 성격, 요약만 보인다.
 */

interface RawSet {
  agent: string;
  source: string;
  tag: string;
  cards: { id: string; page: string; summary: string; quote?: string; quoteKo?: string }[];
}

export interface EvidenceCard {
  id: string;
  expert: ExpertId;
  /** 자료 짧은 이름, 예: Koch(1968) */
  sourceShort: string;
  /** 자료 서지 전체 */
  source: string;
  /** 자료 성격 꼬리표, 예: 나치 정부의 선전용 발표 (…) */
  tag: string;
  page: string;
  summary: string;
  quote?: string;
  quoteKo?: string;
}

/** 학생 화면에 보내는 카드 (원문 인용은 빼고 보낸다) */
export type CardInfo = Pick<EvidenceCard, "id" | "expert" | "sourceShort" | "tag" | "page" | "summary">;

const SETS: [RawSet, string][] = [
  [trevorRoper, "Trevor-Roper(1960)"],
  [hillgruber, "Hillgruber(1974)"],
  [koch, "Koch(1968)"],
  [broszat, "Broszat(1970)"],
  [petition, "경제학자 1,028명 성명(1930)"],
  [funk, "풍크 발표 기사(1940)"],
  [speeches, "히틀러 청소년 연설(1937~38)"],
  [hjLaw, "히틀러 유겐트법(1936)"],
  [kwon, "권형진 논문(2007)"],
  [whiteRose, "백장미단 전단(1942~43)"],
];

export const ALL_CARDS: EvidenceCard[] = SETS.flatMap(([set, sourceShort]) =>
  set.cards.map((c) => ({
    ...c,
    expert: set.agent as ExpertId,
    sourceShort,
    source: set.source,
    tag: set.tag,
  })),
);

const BY_ID = new Map(ALL_CARDS.map((c) => [c.id, c]));

export function getCard(id: string): EvidenceCard | undefined {
  return BY_ID.get(id);
}

export function cardsFor(expert: ExpertId): EvidenceCard[] {
  return ALL_CARDS.filter((c) => c.expert === expert);
}

/** 자료별로 묶은 카드 (프롬프트에 넣을 때 쓴다) */
export function sourcesFor(expert: ExpertId) {
  return SETS.filter(([set]) => set.agent === expert).map(([set, sourceShort]) => ({
    sourceShort,
    source: set.source,
    tag: set.tag,
    cards: set.cards,
  }));
}

export function cardInfo(c: EvidenceCard): CardInfo {
  return { id: c.id, expert: c.expert, sourceShort: c.sourceShort, tag: c.tag, page: c.page, summary: c.summary };
}

const CITE = /(정치|경제|사회문화)\s*-\s*(\d{1,3})/g;

/**
 * 답에 붙은 카드 번호를 찾는다. [정치-2], [정치-2, 정치-5], (경제-13) 같은 꼴을 모두 읽는다.
 * cards: 이 전문가의 카드로 확인된 번호(나온 순서, 중복 없음)
 * unknown: 카드 목록에 없거나 다른 전문가의 카드 번호
 */
export function parseCitations(text: string, expert: ExpertId): { cards: string[]; unknown: string[] } {
  const cards: string[] = [];
  const unknown: string[] = [];
  for (const m of text.matchAll(CITE)) {
    const id = `${m[1]}-${Number(m[2])}`;
    const card = BY_ID.get(id);
    const list = card && card.expert === expert ? cards : unknown;
    if (!list.includes(id)) list.push(id);
  }
  return { cards, unknown };
}
