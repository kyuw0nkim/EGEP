"use client";

import { useState } from "react";
import { useTeacher } from "@/components/TeacherContext";
import { EXPERTS, LESSON_TITLES, shortId } from "@/lib/constants";
import { teacherUpdate } from "@/lib/teacherApi";
import { EXPERT_IDS, type ExpertId, type LessonNo, type Source } from "@/lib/types";

/** T0 수업 설정: 진행 차시, 명단, 사료, 요인, 문항, 사례 자료 */
export default function TeacherSetup() {
  const { state, reload } = useTeacher();
  const className = state.classes.find((c) => c.id === state.cls)?.name ?? "";
  const [msg, setMsg] = useState<{ key: string; text: string; error?: boolean } | null>(null);

  async function run(key: string, body: Record<string, unknown>, ok = "저장했습니다.") {
    try {
      await teacherUpdate(body);
      await reload();
      setMsg({ key, text: ok });
    } catch (e) {
      setMsg({ key, text: (e as Error).message, error: true });
    }
  }
  const note = (key: string) =>
    msg?.key === key ? <span style={{ fontSize: 13, color: msg.error ? "var(--t-danger)" : "var(--t-ok)" }}>{msg.text}</span> : null;

  return (
    <>
      <p className="t-kicker">SETUP · TEACHER VIEW</p>
      <h1 className="t-title">수업 설정</h1>
      <p className="t-lead">학생 화면에 열 차시를 고르고, 명단·사료·문항을 준비합니다.</p>

      <section className="t-card">
        <h3 style={{ marginTop: 0 }}>{className} 학생 화면에 열 차시</h3>
        <div className="t-toolbar">
          {([0, 1, 3, 4, 5] as LessonNo[]).map((n) => (
            <button
              key={n}
              className={`t-btn${state.settings.activeLesson === n ? " primary" : ""}`}
              onClick={() => run("lesson", { action: "settings", patch: { activeLesson: n } }, `${className}에 ${LESSON_TITLES[n]}을(를) 열었습니다.`)}
            >
              {LESSON_TITLES[n]}
            </button>
          ))}
          {note("lesson")}
        </div>
        <p style={{ fontSize: 13, color: "var(--t-muted)", margin: 0 }}>
          반마다 따로 엽니다. 학생은 학번으로 입장하면 자기 반에 열린 차시 화면으로 이동합니다. 1·2차시는 한 시간에 함께 진행하므로, 1차시 글을 제출한 학생은 바로 2차시 확인 문항으로 넘어갑니다. 3차시 화면은 아직 개발 전이라 학생에게는 준비 중 안내가 보입니다.
        </p>
        <div className="t-pills" style={{ marginTop: 12 }}>
          {state.classes.map((c) => (
            <span key={c.id} className={`chip ${c.activeLesson ? "blue" : "gray"}`}>
              {c.name}: {LESSON_TITLES[c.activeLesson]}
            </span>
          ))}
        </div>
      </section>

      <Roster key={state.students.map((s) => s.code + s.pair).join()} run={run} note={note} />
      <L3Records run={run} note={note} />
      <Sources run={run} note={note} />

      <div className="t-grid2 t-section">
        <TextListCard
          title="4차시 원인 요인 목록"
          help="한 줄에 '범주,요인'. 범주는 정치·경제·사회문화 중 하나입니다. 원인 연결 단계의 선택지와 게시판 관점 태그에 쓰입니다."
          initial={state.factors.map((f) => `${EXPERTS[f.category].label},${f.label}`).join("\n")}
          onSave={(text) => run("factors", { action: "factors", text })}
          note={note("factors")}
        />
        <TextListCard
          title="2차시 배경지식 확인 문항"
          help="한 줄에 문항 하나. 문항을 바꾸면 이미 제출된 답과 짝이 맞지 않을 수 있으니 수업 전에 정해 주세요."
          initial={state.l2Questions.map((q) => q.text).join("\n")}
          onSave={(text) => run("l2Questions", { action: "l2Questions", text })}
          note={note("l2Questions")}
        />
      </div>

      <CaseMaterial run={run} note={note} />

      <section className="t-card t-section">
        <h3 style={{ marginTop: 0 }}>4차시 설정 (모든 반 공통)</h3>
        <label className="t-switch">
          전문가별 최대 질문 수
          <input
            className="t-input"
            type="number"
            min={1}
            max={20}
            style={{ width: 80 }}
            defaultValue={state.settings.l4MaxTurns}
            onBlur={(e) => run("turns", { action: "settings", patch: { l4MaxTurns: Number(e.target.value) } })}
          />
        </label>{" "}
        {note("turns")}
      </section>

      <section className="t-card t-section" style={{ borderColor: "var(--t-danger-line)" }}>
        <h3 style={{ marginTop: 0 }}>전체 초기화</h3>
        <p style={{ fontSize: 14, color: "var(--t-muted)" }}>다섯 반의 모든 학생 기록과 설정을 지우고 처음 상태(1~5반, 반마다 26명)로 돌립니다. 먼저 데이터를 내려받아 두세요.</p>
        <button
          className="t-btn danger"
          onClick={() => {
            const typed = prompt("모든 데이터를 지웁니다. 계속하려면 RESET을 입력하세요.");
            if (typed === "RESET") void run("reset", { action: "reset", confirm: "RESET" }, "초기화했습니다.");
          }}
        >
          모든 데이터 초기화
        </button>{" "}
        {note("reset")}
      </section>
    </>
  );
}

type Run = (key: string, body: Record<string, unknown>, ok?: string) => Promise<void>;
type Note = (key: string) => React.ReactNode;

function Roster({ run, note }: { run: Run; note: Note }) {
  const { state } = useTeacher();
  const className = state.classes.find((c) => c.id === state.cls)?.name ?? "";
  const [text, setText] = useState(() =>
    state.students.map((s) => `${s.code},${shortId(s.pair)},${shortId(state.pairs.find((p) => p.id === s.pair)?.team ?? "")}`).join("\n"),
  );
  const [count, setCount] = useState(26);
  return (
    <section className="t-card t-section">
      <h3 style={{ marginTop: 0 }}>{className} 명단 ({state.students.length}명)</h3>
      <div className="t-grid2">
        <div>
          <p style={{ fontSize: 13, color: "var(--t-muted)", marginTop: 0 }}>
            한 줄에 &lsquo;학번,조,팀&rsquo; (예: 2101,01,A). 학번은 학교에서 쓰는 학년·반·번호 네 자리입니다. 같은 조 두 명은 3·4차시에 함께 탐구하고, 같은 팀의 조들은 5차시에 4인 집단이 됩니다. 결석생이 있으면 조와 팀을 여기서 바꿔 주세요.
          </p>
          <textarea className="t-textarea" style={{ minHeight: 220, fontFamily: "monospace" }} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="t-toolbar" style={{ marginTop: 8 }}>
            <button className="t-btn primary" onClick={() => run("roster", { action: "roster", text })}>
              명단 저장
            </button>
            <span style={{ fontSize: 13, color: "var(--t-muted)" }}>또는 번호 순서대로</span>
            <input className="t-input" type="number" min={2} max={40} style={{ width: 70 }} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="학생 수" />
            <button
              className="t-btn"
              onClick={() => {
                if (confirm(`${className} 명단을 ${count}명 기본 구성(번호 순서 2인 조, 두 조씩 한 팀)으로 다시 만듭니다. 계속할까요?`)) {
                  void run("roster", { action: "rosterDefault", count }, "기본 구성으로 다시 만들었습니다.");
                }
              }}
            >
              명으로 다시 만들기
            </button>
            {note("roster")}
          </div>
        </div>
        <div>
          <table className="t-table">
            <thead>
              <tr>
                <th>팀</th>
                <th>조</th>
                <th>학생</th>
              </tr>
            </thead>
            <tbody>
              {state.pairs.map((p) => (
                <tr key={p.id}>
                  <td>{shortId(p.team)}팀</td>
                  <td>{shortId(p.id)}조</td>
                  <td>
                    {state.students
                      .filter((s) => s.pair === p.id)
                      .map((s) => s.code)
                      .join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function L3Records({ run, note }: { run: Run; note: Note }) {
  const { state } = useTeacher();
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<{ firstThought: string; summaries: Partial<Record<ExpertId, string>> }>({ firstThought: "", summaries: {} });
  const demoCount = Object.values(state.l3).filter((v) => v.demo).length;

  function open(pairId: string) {
    const cur = state.l3[pairId];
    setForm({ firstThought: cur?.firstThought ?? "", summaries: { ...(cur?.summaries ?? {}) } });
    setEditing(pairId);
  }

  return (
    <section className="t-card t-section">
      <h3 style={{ marginTop: 0 }}>3차시 기록 (4차시에서 불러오는 내용)</h3>
      <div className="t-note t-warn">
        3차시 화면은 아직 개발 전입니다. 4차시 &lsquo;이어가기&rsquo;와 &lsquo;관점 비교&rsquo;는 조별 공동 첫 생각과 전문가별 한 줄 정리를 불러오므로, 지금은 시연 기록({demoCount}개 조)이 들어 있습니다. 실제 수업에서는 시연 기록을 지우고 조별로 직접 입력하거나 3차시 개발 후 자동으로 채웁니다.
      </div>
      <div className="t-toolbar">
        <button className="t-btn" onClick={() => run("l3", { action: "l3", op: "clearDemo" }, "시연 기록을 지웠습니다.")}>
          시연 기록 지우기
        </button>
        <button className="t-btn" onClick={() => run("l3", { action: "l3", op: "reseedDemo" }, "비어 있는 조에 시연 기록을 넣었습니다.")}>
          빈 조에 시연 기록 넣기
        </button>
        {note("l3")}
      </div>
      <table className="t-table">
        <thead>
          <tr>
            <th style={{ width: 60 }}>조</th>
            <th>공동 첫 생각</th>
            {EXPERT_IDS.map((e) => (
              <th key={e}>{EXPERTS[e].label} 정리</th>
            ))}
            <th style={{ width: 70 }} />
          </tr>
        </thead>
        <tbody>
          {state.pairs.map((p) => {
            const r = state.l3[p.id];
            return (
              <tr key={p.id}>
                <td>
                  {shortId(p.id)}조 {r?.demo && <span className="chip gray">시연</span>}
                </td>
                <td>{r?.firstThought ?? <span style={{ color: "var(--t-faint)" }}>없음</span>}</td>
                {EXPERT_IDS.map((e) => (
                  <td key={e} style={{ fontSize: 13 }}>
                    {r?.summaries[e] ?? ""}
                  </td>
                ))}
                <td>
                  <button className="t-btn small" onClick={() => open(p.id)}>
                    입력
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {editing && (
        <div className="t-card" style={{ marginTop: 12, background: "var(--t-subtle)" }}>
          <h4 style={{ marginTop: 0 }}>{shortId(editing)}조 3차시 기록</h4>
          <label className="t-field">
            <span>공동 첫 생각</span>
            <textarea className="t-textarea" style={{ minHeight: 60 }} value={form.firstThought} onChange={(e) => setForm({ ...form, firstThought: e.target.value })} />
          </label>
          {EXPERT_IDS.map((e) => (
            <label key={e} className="t-field">
              <span>{EXPERTS[e].label} 전문가 대화 후 한 줄 정리 (비우면 방문하지 않은 것으로 봄)</span>
              <input
                className="t-input"
                value={form.summaries[e] ?? ""}
                onChange={(ev) => setForm({ ...form, summaries: { ...form.summaries, [e]: ev.target.value } })}
              />
            </label>
          ))}
          <div className="t-toolbar">
            <button
              className="t-btn primary"
              onClick={async () => {
                await run("l3", { action: "l3", op: "edit", pairId: editing, ...form });
                setEditing(null);
              }}
            >
              저장
            </button>
            <button className="t-btn" onClick={() => setEditing(null)}>
              취소
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Sources({ run, note }: { run: Run; note: Note }) {
  const { state } = useTeacher();
  const [list, setList] = useState<Source[]>(() => state.sources.map((s) => ({ ...s })));
  const update = (i: number, patch: Partial<Source>) => setList((l) => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <section className="t-card t-section">
      <h3 style={{ marginTop: 0 }}>사료 목록</h3>
      <p style={{ fontSize: 13, color: "var(--t-muted)", marginTop: 0 }}>
        전문가 에이전트는 연결된 사료만 근거로 들고, 사료 번호를 밝혀 답합니다. 원문을 비워 두면 제목만 참고하고 내용을 지어내지 않도록 했습니다. &lsquo;공통&rsquo;은 세 전문가 모두 씁니다.
      </p>
      {list.map((s, i) => (
        <div key={i} className="t-card" style={{ marginBottom: 10, background: "var(--t-subtle)" }}>
          <div className="t-toolbar">
            <input className="t-input" style={{ width: 90 }} placeholder="P-01" value={s.id} onChange={(e) => update(i, { id: e.target.value })} />
            <input className="t-input" style={{ flex: 1, minWidth: 200 }} placeholder="사료 제목" value={s.title} onChange={(e) => update(i, { title: e.target.value })} />
            <select className="t-select" value={s.expert} onChange={(e) => update(i, { expert: e.target.value as ExpertId | "" })}>
              <option value="">공통</option>
              {EXPERT_IDS.map((e) => (
                <option key={e} value={e}>
                  {EXPERTS[e].label} 전문가
                </option>
              ))}
            </select>
            <button className="t-btn small danger" onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
              삭제
            </button>
          </div>
          <input className="t-input" style={{ width: "100%", marginBottom: 8 }} placeholder="출처" value={s.citation} onChange={(e) => update(i, { citation: e.target.value })} />
          <textarea className="t-textarea" style={{ minHeight: 80 }} placeholder="사료 원문 (교사가 검토한 내용)" value={s.body} onChange={(e) => update(i, { body: e.target.value })} />
        </div>
      ))}
      <div className="t-toolbar">
        <button
          className="t-btn"
          onClick={() => setList((l) => [...l, { id: `P-${String(l.length + 1).padStart(2, "0")}`, title: "", expert: "", citation: "", body: "" }])}
        >
          ＋ 사료 추가
        </button>
        <button className="t-btn primary" onClick={() => run("sources", { action: "sources", sources: list })}>
          사료 저장
        </button>
        {note("sources")}
      </div>
    </section>
  );
}

function TextListCard({ title, help, initial, onSave, note }: { title: string; help: string; initial: string; onSave: (text: string) => void; note: React.ReactNode }) {
  const [text, setText] = useState(initial);
  return (
    <section className="t-card">
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <p style={{ fontSize: 13, color: "var(--t-muted)", marginTop: 0 }}>{help}</p>
      <textarea className="t-textarea" style={{ minHeight: 200 }} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="t-toolbar" style={{ marginTop: 8 }}>
        <button className="t-btn primary" onClick={() => onSave(text)}>
          저장
        </button>
        {note}
      </div>
    </section>
  );
}

function CaseMaterial({ run, note }: { run: Run; note: Note }) {
  const { state } = useTeacher();
  const [title, setTitle] = useState(state.caseMaterial.title);
  const [body, setBody] = useState(state.caseMaterial.body);
  return (
    <section className="t-card t-section">
      <h3 style={{ marginTop: 0 }}>5차시 사례 자료 (중동 분쟁)</h3>
      <p style={{ fontSize: 13, color: "var(--t-muted)", marginTop: 0 }}>
        학생이 개인 사후 응답을 제출하고 교사가 협력 논증 단계를 연 뒤에만 보입니다. 비워 두면 &lsquo;선생님이 나눠 준 자료를 읽어 주세요&rsquo;라고 안내합니다.
      </p>
      <input className="t-input" style={{ width: "100%", marginBottom: 8 }} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="t-textarea" style={{ minHeight: 160 }} placeholder="사례 자료 본문" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="t-toolbar" style={{ marginTop: 8 }}>
        <button className="t-btn primary" onClick={() => run("case", { action: "case", title, body })}>
          자료 저장
        </button>
        {note("case")}
      </div>
    </section>
  );
}
