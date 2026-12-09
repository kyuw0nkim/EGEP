import type { DB, L3Pair, Pair, Student, Team } from "./types";

/** 기본 학급 구성: 16명, 2인 1조 8개, 4인 팀 4개 (교사 화면에서 바꿀 수 있음) */
export function defaultRoster(): { students: Student[]; pairs: Pair[]; teams: Team[] } {
  const students: Student[] = [];
  const pairs: Pair[] = [];
  const teamIds = ["A", "B", "C", "D"];
  for (let p = 1; p <= 8; p++) {
    const pairId = String(p).padStart(2, "0");
    pairs.push({ id: pairId, team: teamIds[Math.floor((p - 1) / 2)] });
    for (let k = 0; k < 2; k++) {
      const n = (p - 1) * 2 + k + 1;
      students.push({ code: `S${String(n).padStart(2, "0")}`, pair: pairId });
    }
  }
  const teams = teamIds.map((id) => ({ id, name: `${id}팀` }));
  return { students, pairs, teams };
}

/** 3차시가 개발되기 전, 4차시를 시험할 수 있도록 넣는 시연용 3차시 결과 */
export function demoL3(pairIds: string[]): Record<string, L3Pair> {
  const out: Record<string, L3Pair> = {};
  for (const id of pairIds) {
    out[id] = {
      firstThought: "제2차 세계대전은 경제 위기와 국가 간 갈등 때문에 일어났다고 생각한다.",
      summaries: {
        politics: "독일의 팽창정책을 영국, 프랑스가 제때 막지 못한 것이 전쟁으로 이어졌다.",
        economy: "대공황으로 생활이 어려워지자 사람들이 극단적인 해결책을 지지하게 되었다.",
        society: "민족주의와 선전이 사람들을 전쟁에 동원하는 데 큰 역할을 했다.",
      },
      visited: ["politics", "economy", "society"],
      demo: true,
    };
  }
  return out;
}

export function createSeed(): DB {
  const { students, pairs, teams } = defaultRoster();
  return {
    version: 1,
    settings: {
      activeLesson: 1,
      boardPublished: false,
      l4MaxTurns: 5,
      l5TeamOpen: false,
      l5IndividualClosed: false,
      l5ShowPreAfterSubmit: false,
    },
    students,
    pairs,
    teams,
    sources: [
      {
        id: "P-01",
        title: "독일의 팽창정책과 유럽 외교 연표",
        expert: "politics",
        citation: "",
        body: "",
      },
    ],
    factors: [
      { id: "f-depression", label: "대공황과 경제 위기", category: "economy" },
      { id: "f-unemployment", label: "실업 증가와 생활고", category: "economy" },
      { id: "f-resources", label: "자원, 시장 확보 경쟁", category: "economy" },
      { id: "f-instability", label: "정치적 불안", category: "politics" },
      { id: "f-extremism", label: "극단주의 세력 성장", category: "politics" },
      { id: "f-expansion", label: "팽창정책", category: "politics" },
      { id: "f-appeasement", label: "국제사회의 대응(유화정책)", category: "politics" },
      { id: "f-versailles", label: "베르사유 체제에 대한 불만", category: "politics" },
      { id: "f-nationalism", label: "민족주의", category: "society" },
      { id: "f-racism", label: "인종주의", category: "society" },
      { id: "f-propaganda", label: "선전과 대중 동원", category: "society" },
    ],
    l2Questions: [
      { id: "q1", text: "제2차 세계대전이 일어나기 전 세계는 어떤 상황이었나요? 오늘 배운 배경을 정리해 보세요." },
      { id: "q2", text: "전쟁의 전개 과정에서 중요하다고 생각하는 사건 두 가지와 그 이유를 쓰세요." },
      { id: "q3", text: "제2차 세계대전의 결과로 세계는 어떻게 달라졌나요?" },
      { id: "q4", text: "오늘 수업 내용 중 더 알고 싶거나 헷갈리는 점을 쓰세요." },
    ],
    caseMaterial: { title: "중동 분쟁 사례 자료", body: "" },
    l1: {},
    l2: {},
    l3: demoL3(pairs.map((p) => p.id)),
    l4: {},
    l5Individual: {},
    l5Teams: {},
    reviews: {},
    events: [],
  };
}
