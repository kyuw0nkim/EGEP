import { EXPERT_IDS, type ExpertId, type Factor, type L3Pair, type L4Pair } from "./types";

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

// ───────────────────────── 3차시 ─────────────────────────

/** 3차시에 참여한 학생: 첫 생각을 쓴 짝. 결석한 짝은 빠진다. */
export function l3Participants(l3: L3Pair, members: string[]): string[] {
  return members.filter((c) => l3.firstThoughts?.[c]?.text.trim());
}

/** 전문가에게 한 질문 수 */
export function l3Asked(l3: L3Pair | null | undefined, expert: ExpertId): number {
  return (l3?.messages ?? []).filter((m) => m.expert === expert && m.role === "student").length;
}

/** 제출할 수 있으면 null, 아니면 이유. 세 전문가를 모두 만나고, 참여한 학생마다 세 한 줄 정리를 써야 한다. */
export function l3Ready(l3: L3Pair, members: string[]): string | null {
  const who = l3Participants(l3, members);
  if (!who.length) return "첫 생각을 먼저 써 주세요.";
  const notMet = EXPERT_IDS.filter((e) => l3Asked(l3, e) === 0);
  if (notMet.length) return "세 전문가를 모두 만나야 제출할 수 있습니다.";
  for (const c of who) {
    for (const e of EXPERT_IDS) {
      if (!l3.summariesBy?.[c]?.[e]?.text.trim()) return `${c} 학생의 한 줄 정리가 아직 비어 있습니다.`;
    }
  }
  return null;
}

/**
 * 4차시에서 보여 줄 3차시 글. 학생별 기록이 있으면 학생마다 한 줄, 없으면(교사 입력, 시연 기록) 조 기록 한 줄.
 * key가 "first"면 첫 생각, 전문가 id면 그 전문가의 한 줄 정리.
 */
export function l3Lines(l3: L3Pair | null | undefined, key: "first" | ExpertId): { code?: string; text: string }[] {
  if (!l3) return [];
  const byStudent = l3.manual
    ? []
    :
    key === "first"
      ? Object.entries(l3.firstThoughts ?? {}).map(([code, t]) => ({ code, text: t.text.trim() }))
      : Object.entries(l3.summariesBy ?? {}).map(([code, t]) => ({ code, text: t[key]?.text.trim() ?? "" }));
  const rows = byStudent.filter((r) => r.text).sort((a, b) => a.code.localeCompare(b.code));
  if (rows.length) return rows;
  const legacy = key === "first" ? l3.firstThought : l3.summaries[key];
  return legacy?.trim() ? [{ text: legacy.trim() }] : [];
}
