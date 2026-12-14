import { cardsFor, parseCitations, type EvidenceCard } from "./cards";
import type { ChatMessage, ExpertId } from "./types";

// 한국어 조사와 띄어쓰기 차이를 고려해 낱말 안에서 두 글자씩 비교한다.
function terms(text: string) {
  const result = new Set<string>();
  for (const word of text.toLowerCase().match(/[가-힣a-z0-9]+/g) ?? []) {
    for (let i = 1; i < word.length; i++) result.add(word.slice(i - 1, i + 1));
  }
  return result;
}
const indexes = new Map<ExpertId, ReturnType<typeof buildIndex>>();
function buildIndex(expert: ExpertId) {
  const counts = new Map<string, number>();
  const docs = cardsFor(expert).map((card) => {
    const words = terms([card.sourceShort, card.summary, card.quoteKo].join(" "));
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
    return { card, words };
  });
  return { docs, counts };
}

export function retrieve(expert: ExpertId, question: string, history: ChatMessage[]): EvidenceCard[] {
  if (!indexes.has(expert)) indexes.set(expert, buildIndex(expert));
  const { docs, counts } = indexes.get(expert)!;
  const query = terms(question.replace(/에 대해|알려\s*줘|설명해|주세요/g, " "));
  const recent = terms(
    history
      .slice(-2)
      .map((m) => m.text)
      .join(" "),
  );
  const cited = parseCitations(question, expert).cards;
  const previous = history.at(-1)?.cards ?? [];
  const ranked = docs
    .map(({ card, words }) => {
      let score = 0;
      for (const w of words) {
        const weight = Math.log((docs.length + 1) / counts.get(w)!);
        score += weight * (query.has(w) ? 1 : recent.has(w) ? 0.25 : 0);
      }
      return { card, score: score / Math.sqrt(words.size || 1) };
    })
    .sort((a, b) => b.score - a.score);
  const selected = new Set<EvidenceCard>();
  function add(card?: EvidenceCard) {
    if (card && selected.size < 12) selected.add(card);
  }
  for (const id of [...cited, ...previous.slice(0, 3)]) add(docs.find((d) => d.card.id === id)?.card);
  for (const item of ranked) if (item.score && selected.size < 8) add(item.card);
  // 모호한 질문에도 한 자료에 치우치지 않게 각 사료의 상위 카드를 포함한다.
  const sources = new Set(ranked.map((d) => d.card.sourceShort));
  for (let i = 0; i < 12 && selected.size < 12; i++)
    for (const source of sources) add(ranked.filter((d) => d.card.sourceShort === source)[i]?.card);
  return [...selected];
}
