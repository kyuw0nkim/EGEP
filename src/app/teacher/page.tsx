"use client";

import { useState } from "react";
import { useTeacher } from "@/components/TeacherContext";
import { useConfirm } from "@/components/Feedback";
import { EXPERTS, LESSON_TITLES, shortId } from "@/lib/constants";
import { teacherUpdate } from "@/lib/teacherApi";
import { api, fmtTime } from "@/lib/client";
import type { AiErrorInfo } from "@/lib/ai";
import { EXPERT_IDS, type ExpertId, type LessonNo, type Source } from "@/lib/types";

/** T0 수업 설정: 진행 차시, 명단, 사료, 요인, 문항, 사례 자료 */
export default function TeacherSetup() {
  const { state, reload } = useTeacher();
  const className = state.classes.find((c) => c.id === state.cls)?.name ?? "";
  const confirm = useConfirm();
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
    msg?.key === key ? (
      <span className={`t-msg ${msg.error ? "error" : "ok"}`} role={msg.error ? "alert" : "status"}>
        {msg.text}
      </span>
    ) : null;

  return (
    <>
      <p className="t-kicker">SETUP TEACHER VIEW</p>
      <h1 className="t-title">수업 설정</h1>
      <p className="t-lead">학생 화면에 열 차시를 고르고, 명단, 사료, 문항을 준비합니다.</p>

      <nav className="t-jump" aria-label="이 화면의 구역">
        <a href="#sec-lesson">진행 차시</a>
        <a href="#sec-ai">AI 연결</a>
        <a href="#sec-roster">학급 명단</a>
        <a href="#sec-l3">3차시 기록</a>
        <a href="#sec-sources">사료</a>
        <a href="#sec-lists">요인, 문항</a>
        <a href="#sec-case">5차시 사례 자료</a>
        <a href="#sec-l4">3, 4차시 설정</a>
        <a href="#sec-clear">학생 기록 초기화</a>
        <a href="#sec-reset">전체 초기화</a>
      </nav>

      <section className="t-card t-section" id="sec-lesson" aria-labelledby="h-lesson">
        <h2 id="h-lesson" style={{ marginTop: 0 }}>{className} 학생 화면에 열 차시</h2>
        <div className="t-toolbar" role="group" aria-label="학생 화면에 열 차시">
          {([0, 1, 3, 4, 5] as LessonNo[]).map((n) => (
            <button
              key={n}
              className={`t-btn${state.settings.activeLesson === n ? " primary" : ""}`}
              aria-pressed={state.settings.activeLesson === n}
              onClick={() => run("lesson", { action: "settings", patch: { activeLesson: n } }, `${className}에 ${LESSON_TITLES[n]}을(를) 열었습니다.`)}
            >
              {LESSON_TITLES[n]}
            </button>
          ))}
          {note("lesson")}
        </div>
        <p className="t-help" style={{ marginBottom: 0 }}>
          반마다 따로 엽니다. 학생은 학번으로 입장하면 자기 반에 열린 차시 화면으로 이동합니다. 1, 2차시는 한 시간에 함께 진행하므로, 1차시 글을 제출한 학생은 바로 2차시 확인 문항으로 넘어갑니다. 3차시는 학생이 혼자 세 전문가와 대화하는 화면이 열립니다(1인 학습). 4차시에 짝과 3차시 기록을 함께 봅니다.
        </p>
        <div className="t-pills" style={{ marginTop: 12 }}>
          {state.classes.map((c) => (
            <span key={c.id} className={`chip ${c.activeLesson ? "blue" : "gray"}`}>
              {c.name}: {LESSON_TITLES[c.activeLesson]}
            </span>
          ))}
        </div>
      </section>

      <AiConnection />
      <Roster key={state.students.map((s) => s.code + s.pair).join()} run={run} note={note} />
      <L3Records run={run} note={note} />
      <Sources run={run} note={note} />

      <div className="t-grid2 t-section" id="sec-lists">
        <TextListCard
          title="4차시 원인 요인 목록"
          help="한 줄에 '범주,요인'. 범주는 정치, 경제, 사회문화 중 하나입니다. 원인 연결 단계의 선택지와 게시판 관점 태그에 쓰입니다."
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

      <section className="t-card t-section" id="sec-l4" aria-labelledby="h-l4">
        <h2 id="h-l4" style={{ marginTop: 0 }}>3, 4차시 설정 (모든 반 공통)</h2>
        <div style={{ display: "grid", gap: 10 }}>
          <TurnsInput
            label="3차시 전문가별 최대 질문 수 (1~20)"
            value={state.settings.l3MaxTurns}
            onSave={(n) => run("turns", { action: "settings", patch: { l3MaxTurns: n } })}
            onInvalid={() => setMsg({ key: "turns", text: "1에서 20 사이의 숫자를 입력해 주세요.", error: true })}
          />
          <TurnsInput
            label="4차시 전문가별 최대 질문 수 (1~20)"
            value={state.settings.l4MaxTurns}
            onSave={(n) => run("turns", { action: "settings", patch: { l4MaxTurns: n } })}
            onInvalid={() => setMsg({ key: "turns", text: "1에서 20 사이의 숫자를 입력해 주세요.", error: true })}
          />
        </div>{" "}
        {note("turns")}
      </section>

      <ClearStudents />

      <section className="t-card t-section" id="sec-reset" aria-labelledby="h-reset" style={{ borderColor: "var(--t-danger-line)" }}>
        <h2 id="h-reset" style={{ marginTop: 0 }}>전체 초기화</h2>
        <p className="t-help">다섯 반의 모든 학생 기록과 설정을 지우고 처음 상태(1~5반, 반마다 26명)로 돌립니다. 먼저 <a href="/teacher/export">데이터 내보내기</a>에서 백업을 받아 두세요.</p>
        <button
          className="t-btn danger"
          onClick={async () => {
            const ok = await confirm({
              title: "모든 데이터를 지울까요?",
              body: (
                <>
                  <p>학생 기록, 명단, 사료, 설정이 모두 지워지고 처음 상태로 돌아갑니다. 되돌릴 수 없습니다.</p>
                </>
              ),
              tone: "danger",
              requireText: "RESET",
              confirmLabel: "모두 지우기",
            });
            if (ok) void run("reset", { action: "reset", confirm: "RESET" }, "초기화했습니다.");
          }}
        >
          모든 데이터 초기화
        </button>{" "}
        {note("reset")}
      </section>
    </>
  );
}

function TurnsInput({ label, value, onSave, onInvalid }: { label: string; value: number; onSave: (n: number) => void; onInvalid: () => void }) {
  return (
    <label className="t-switch">
      {label}
      <input
        key={value}
        className="t-input"
        type="number"
        min={1}
        max={20}
        style={{ width: 80 }}
        defaultValue={value}
        onBlur={(e) => {
          const n = Math.round(Number(e.target.value));
          if (!Number.isFinite(n) || n < 1 || n > 20) {
            e.target.value = String(value);
            onInvalid();
            return;
          }
          if (n !== value) onSave(n);
        }}
      />
    </label>
  );
}

type AiTest = { ok: true; text: string; model: string; ms: number } | { ok: false; error: AiErrorInfo; ms: number };

const WHERE: Record<string, string> = { l3: "3차시 대화", l4: "4차시", test: "연결 시험" };

/** 지금 시연 응답인지 실제 AI 응답인지, 마지막 호출 결과, 연결 시험 */
function AiConnection() {
  const { state, reload } = useTeacher();
  const info = state.aiInfo;
  const last = state.aiStatus && state.aiStatus.mode === info.mode ? state.aiStatus : null;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiTest | null>(null);

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      const r = await api<{ test: AiTest }>("/api/teacher/update", { action: "aiTest" });
      setResult(r.test);
      await reload();
    } catch (e) {
      setResult({ ok: false, ms: 0, error: { kind: "unknown", retryable: false, teacher: (e as Error).message, student: "", detail: "" } });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="t-card t-section" id="sec-ai" aria-labelledby="h-ai">
      <h2 id="h-ai" style={{ marginTop: 0 }}>AI 연결 (3, 4차시 전문가)</h2>
      <p style={{ margin: "0 0 6px" }}>
        {info.mode === "mock" ? (
          <span className="chip orange">시연 응답 모드</span>
        ) : (
          <span className="chip green">실제 AI 응답</span>
        )}{" "}
        {info.mode === "mock" ? "학생에게 미리 쓴 시연 응답이 나갑니다. 답 앞에 [시연 응답]이 붙습니다." : `${info.provider}, 모델 ${info.model}`}
      </p>
      <p className="t-help" style={{ margin: "0 0 6px" }}>{info.reason}</p>
      {info.problem && (
        <div className="t-note t-warn" role="alert">
          {info.problem}
        </div>
      )}
      {last && (
        <div className={`t-note${last.ok ? "" : " t-warn"}`}>
          <strong>
            마지막 AI 응답: {last.ok ? "성공" : "실패"}
          </strong>{" "}
          {fmtTime(last.at)}, {WHERE[last.where] ?? last.where}
          {last.ms !== undefined && `, ${(last.ms / 1000).toFixed(1)}초`}
          {last.model && `, ${last.model}`}
          {!last.ok && (
            <>
              <br />
              {last.message}
              {last.detail && <div style={{ fontFamily: "monospace", fontSize: 12, marginTop: 4, wordBreak: "break-all" }}>원래 오류: {last.detail}</div>}
            </>
          )}
        </div>
      )}
      <div className="t-toolbar">
        <button className="t-btn" onClick={test} disabled={busy}>
          {busy ? "시험하는 중…" : "AI 연결 시험"}
        </button>
        {result &&
          (result.ok ? (
            <span className="t-msg ok" role="status">
              연결됨 ({result.model}, {(result.ms / 1000).toFixed(1)}초): {result.text}
            </span>
          ) : (
            <span className="t-msg error" role="alert">
              실패: {result.error.teacher}
            </span>
          ))}
      </div>
      <p className="t-help" style={{ marginBottom: 0 }}>
        모드는 Vercel 환경변수로 정합니다. 키가 없거나 AI_MODE=mock이면 시연 응답, GEMINI_API_KEY나 ANTHROPIC_API_KEY가 있으면 실제 응답입니다. 환경변수를 바꾼 뒤에는 다시 배포해야 적용됩니다.
      </p>
    </section>
  );
}

type Run = (key: string, body: Record<string, unknown>, ok?: string) => Promise<void>;
type Note = (key: string) => React.ReactNode;

function Roster({ run, note }: { run: Run; note: Note }) {
  const { state } = useTeacher();
  const confirm = useConfirm();
  const className = state.classes.find((c) => c.id === state.cls)?.name ?? "";
  const [text, setText] = useState(() =>
    state.students.map((s) => `${s.code},${shortId(s.pair)}`).join("\n"),
  );
  const [count, setCount] = useState(26);
  return (
    <section className="t-card t-section" id="sec-roster" aria-labelledby="h-roster">
      <h2 id="h-roster" style={{ marginTop: 0 }}>{className} 명단 ({state.students.length}명)</h2>
      <div className="t-grid2">
        <div>
          <p className="t-help">
            한 줄에 &lsquo;학번,조&rsquo; (예: 2101,01). 학번은 학년, 반, 번호를 이어 쓴 네 자리입니다. 같은 조 두 명은 3, 4차시에 함께 탐구하고, 1, 2차시와 5차시는 각자 활동합니다. 결석생이 있으면 조를 여기서 바꿔 주세요.
          </p>
          <textarea className="t-textarea" aria-label="학급 명단 (학번,조)" style={{ minHeight: 220, fontFamily: "monospace" }} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="t-toolbar" style={{ marginTop: 8 }}>
            <button className="t-btn primary" onClick={() => run("roster", { action: "roster", text })}>
              명단 저장
            </button>
            <span style={{ fontSize: 13, color: "var(--t-muted)" }}>또는 번호 순서대로</span>
            <input className="t-input" type="number" min={2} max={40} style={{ width: 70 }} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="학생 수" />
            <button
              className="t-btn"
              onClick={async () => {
                const ok = await confirm({
                  title: `${className} 명단을 다시 만들까요?`,
                  body: <p>{count}명을 번호 순서대로 2인 조로 묶습니다. 지금 명단은 바뀝니다.</p>,
                  confirmLabel: "다시 만들기",
                });
                if (ok) void run("roster", { action: "rosterDefault", count }, "기본 구성으로 다시 만들었습니다.");
              }}
            >
              명으로 다시 만들기
            </button>
            {note("roster")}
          </div>
        </div>
        <div className="t-table-wrap" style={{ alignSelf: "start" }}>
          <table className="t-table">
            <thead>
              <tr>
                <th>조</th>
                <th>학생</th>
              </tr>
            </thead>
            <tbody>
              {state.pairs.map((p) => (
                <tr key={p.id}>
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
    <section className="t-card t-section" id="sec-l3" aria-labelledby="h-l3">
      <h2 id="h-l3" style={{ marginTop: 0 }}>3차시 기록 (4차시에서 불러오는 내용)</h2>
      <div className="t-note t-warn">
        4차시 &lsquo;이어가기&rsquo;와 &lsquo;관점 비교&rsquo;는 이 표의 첫 생각과 전문가별 한 줄 정리를 불러옵니다. 3차시 화면에서 학생이 쓰면 자동으로 채워지고, 시연 기록은 그때 실제 기록으로 바뀝니다(지금 시연 기록 {demoCount}개 조). 3차시에 빠진 조만 여기서 직접 넣으세요. 대화 전문과 카드 열람 기록은 <a href="/teacher/l3">3차시 전문가 대화</a> 화면에서 봅니다.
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
      <div className="t-table-wrap">
      <table className="t-table">
        <thead>
          <tr>
            <th style={{ width: 60 }}>조</th>
            <th>첫 생각</th>
            {EXPERT_IDS.map((e) => (
              <th key={e}>{EXPERTS[e].label} 정리</th>
            ))}
            <th style={{ width: 70 }}>
              <span className="sr-only">입력</span>
            </th>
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
                <td style={{ whiteSpace: "pre-wrap" }}>{r?.firstThought || <span style={{ color: "var(--t-faint)" }}>없음</span>}</td>
                {EXPERT_IDS.map((e) => (
                  <td key={e} style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>
                    {r?.summaries[e] ?? ""}
                  </td>
                ))}
                <td>
                  <button className="t-btn small" onClick={() => open(p.id)} aria-label={`${p.id}조 3차시 기록 입력`}>
                    입력
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      {editing && (
        <div className="t-card" style={{ marginTop: 12, background: "var(--t-subtle)" }}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>{shortId(editing)}조 3차시 기록</h3>
          <label className="t-field">
            <span>첫 생각 (두 학생 것을 함께 적어도 됩니다)</span>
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
    <section className="t-card t-section" id="sec-sources" aria-labelledby="h-sources">
      <h2 id="h-sources" style={{ marginTop: 0 }}>사료 목록</h2>
      <p className="t-help">
        전문가 에이전트는 연결된 사료만 근거로 들고, 사료 번호를 밝혀 답합니다. 원문을 비워 두면 제목만 참고하고 내용을 지어내지 않도록 했습니다. &lsquo;공통&rsquo;은 세 전문가 모두 씁니다.
      </p>
      {list.map((s, i) => (
        <div key={i} className="t-card" style={{ marginBottom: 10, background: "var(--t-subtle)" }}>
          <div className="t-toolbar">
            <input className="t-input" style={{ width: 90 }} aria-label={`사료 ${i + 1} 번호`} placeholder="P-01" value={s.id} onChange={(e) => update(i, { id: e.target.value })} />
            <input className="t-input" style={{ flex: 1, minWidth: 200 }} aria-label={`사료 ${i + 1} 제목`} placeholder="사료 제목" value={s.title} onChange={(e) => update(i, { title: e.target.value })} />
            <select className="t-select" aria-label={`사료 ${i + 1} 연결 전문가`} value={s.expert} onChange={(e) => update(i, { expert: e.target.value as ExpertId | "" })}>
              <option value="">공통</option>
              {EXPERT_IDS.map((e) => (
                <option key={e} value={e}>
                  {EXPERTS[e].label} 전문가
                </option>
              ))}
            </select>
            <button className="t-btn small danger" aria-label={`사료 ${i + 1} 삭제`} onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
              삭제
            </button>
          </div>
          <input className="t-input" style={{ width: "100%", marginBottom: 8 }} aria-label={`사료 ${i + 1} 출처`} placeholder="출처" value={s.citation} onChange={(e) => update(i, { citation: e.target.value })} />
          <textarea className="t-textarea" style={{ minHeight: 80 }} aria-label={`사료 ${i + 1} 원문`} placeholder="사료 원문 (교사가 검토한 내용)" value={s.body} onChange={(e) => update(i, { body: e.target.value })} />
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
      <h2 style={{ marginTop: 0 }}>{title}</h2>
      <p className="t-help">{help}</p>
      <textarea className="t-textarea" aria-label={title} style={{ minHeight: 200 }} value={text} onChange={(e) => setText(e.target.value)} />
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
    <section className="t-card t-section" id="sec-case" aria-labelledby="h-case">
      <h2 id="h-case" style={{ marginTop: 0 }}>5차시 사례 자료 (중동 분쟁)</h2>
      <p className="t-help">
        학생이 개인 사후 응답을 제출하고 교사가 사례 논설문 단계를 연 뒤에만 보입니다. 비워 두면 &lsquo;선생님이 나눠 준 자료를 읽어 주세요&rsquo;라고 안내합니다.
      </p>
      <input className="t-input" aria-label="사례 자료 제목" style={{ width: "100%", marginBottom: 8 }} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="t-textarea" aria-label="사례 자료 본문" style={{ minHeight: 160 }} placeholder="사례 자료 본문" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="t-toolbar" style={{ marginTop: 8 }}>
        <button className="t-btn primary" onClick={() => run("case", { action: "case", title, body })}>
          자료 저장
        </button>
        {note("case")}
      </div>
    </section>
  );
}

/** 학번을 골라 그 학생들의 1~5차시 개인 기록만 지운다. 다른 학생 기록과 명단, 설정은 그대로 둔다. */
function ClearStudents() {
  const { reload } = useTeacher();
  const confirm = useConfirm();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const codes = [...new Set(text.split(/[\s,]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))];

  async function clearAll() {
    if (!codes.length) return;
    const ok = await confirm({
      title: `${codes.join(", ")} 학생의 기록을 지울까요?`,
      body: (
        <>
          <p>이 학생들의 1차시 글, 2차시 응답, 3차시 대화와 정리, 5차시 글, 교사 검토 메모가 지워지고 처음 상태로 돌아갑니다. 되돌릴 수 없습니다.</p>
          <p>적지 않은 다른 학생의 기록은 바뀌지 않습니다. 4차시는 짝과 함께 쓰는 조 기록이라 여기서 지우지 않습니다. 4차시 화면의 &quot;전체 과정 보기&quot;에서 조별로 초기화하세요.</p>
        </>
      ),
      tone: "danger",
      requireText: "초기화",
      confirmLabel: "기록 지우기",
    });
    if (!ok) return;
    const done: string[] = [];
    try {
      for (const code of codes) {
        await teacherUpdate({ action: "clear", kind: "all", id: code });
        done.push(code);
      }
      setMsg({ text: `${done.join(", ")} 학생의 기록을 지웠습니다.` });
      setText("");
    } catch (e) {
      setMsg({ text: `${done.length ? `${done.join(", ")}까지 지웠습니다. ` : ""}${codes[done.length]}: ${(e as Error).message}`, error: true });
    }
    await reload();
  }

  return (
    <section className="t-card t-section" id="sec-clear" aria-labelledby="h-clear" style={{ borderColor: "var(--t-danger-line)" }}>
      <h2 id="h-clear" style={{ marginTop: 0 }}>학생 기록 초기화</h2>
      <p className="t-help">
        시험 삼아 입장한 학번이나 다시 써야 하는 학생의 기록만 지웁니다. 학번을 쉼표나 띄어쓰기로 나눠 적습니다(예: 2401, 2402, 2101). 다른 반 학번도 적을 수 있습니다. 3차시 기록만 지우거나 대화 한 턴만 지우려면 3차시 화면의 학생 줄에서 하세요.
      </p>
      <div className="t-toolbar">
        <label className="sr-only" htmlFor="clear-codes">초기화할 학번</label>
        <input id="clear-codes" className="t-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="2401, 2402, 2101" style={{ maxWidth: 320 }} />
        <button className="t-btn danger" disabled={!codes.length} onClick={() => void clearAll()}>
          이 학생들 기록 지우기
        </button>
        {msg && (
          <span className={`t-msg ${msg.error ? "error" : "ok"}`} role={msg.error ? "alert" : "status"}>
            {msg.text}
          </span>
        )}
      </div>
    </section>
  );
}
