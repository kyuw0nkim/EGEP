import type { ExpertId, Factor, L4Pair } from "./types";

/** 클라이언트, 서버 공용 계산 (서버 전용 모듈을 import하지 않음) */

/** 다음에 초안을 보여줄 전문가: 요인 순위 3위 → 2위 */
export function nextReviewer(l4: Pick<L4Pair, "ranking" | "messages">): ExpertId | null {
  if (l4.ranking.length !== 3) return null;
  const order = [l4.ranking[2], l4.ranking[1]];
  const done = new Set(l4.messages.filter((m) => m.mode === "l4-review" && m.role === "expert").map((m) => m.expert));
  return order.find((e) => !done.has(e)) ?? null;
}

/** 설명문 카드에 붙일 관점 태그: 인과관계 지도에 쓴 요인의 범주 */
export function perspectiveTags(l4: Pick<L4Pair, "links">, factors: Factor[]): ExpertId[] {
  const byId = new Map(factors.map((f) => [f.id, f.category]));
  const set = new Set<ExpertId>();
  for (const l of l4.links) {
    const a = byId.get(l.a);
    const b = byId.get(l.b);
    if (a) set.add(a);
    if (b) set.add(b);
  }
  return (["politics", "economy", "society"] as ExpertId[]).filter((e) => set.has(e));
}

export function factorLabel(factors: Factor[], id: string) {
  return factors.find((f) => f.id === id)?.label ?? id;
}
