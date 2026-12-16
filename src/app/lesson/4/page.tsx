"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { EXPERTS, L4_GUIDE, L4_STEPS, WW2_QUESTION, shortId } from "@/lib/constants";
import { api, copyText, fmtTime, isSubmitShortcut, useAutosave, useLeaveWarning } from "@/lib/client";
import { useConfirm, useToast } from "@/components/Feedback";
import { SaveState } from "@/components/Status";
import { factorLabel, l3Lines, nextReviewer } from "@/lib/logic";
import { useMe } from "@/lib/useMe";
import { EXPERT_IDS, type ExpertId, type Factor, type ChatMessage, type L3Pair, type L3Text, type L4Pair } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { studentAnswer } from "@/lib/studentAnswer";

const BADGE = "4차시 공동 탐구";

interface L4View {
  pairId: string;
  members: string[];
  l3: L3Pair | null;
  /** 짝 두 사람이 3차시에 혼자 한 활동 (학번별) */
  l3Talks: Record<string, { firstThought: string; summaries: Partial<Record<ExpertId, L3Text>>; messages: ChatMessage[] }>;
  l4: L4Pair | null;
  factors: Factor[];
  sources: { id: string; title: string; expert: string }[];
  maxTurns: number;
  boardPublished: boolean;
  aiMode: "claude" | "gemini" | "mock";
}

type TextField = "question" | "comparisonNote" | "draft" | "reflection";

const EMPTY_L4: L4Pair = {
  step: 1,
  question: "",
  comparisonNote: "",
  messages: [],
  links: [],
  ranking: [],
  draft: "",
  draftVersions: [],
  reflection: "",
  updatedAt: "",
};

export default function Lesson4() {
  const { data: me } = useMe();
  const [view, setView] = useState<L4View | null>(null);
  const [step, setStep] = useState(1);
  const [texts, setTexts] = useState<Record<TextField, string>>({ question: "", comparisonNote: "", draft: "", reflection: "" });
  const [author, setAuthor] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{expert:unknown; action:unknown; text:string} | null>(null);
  const [busy, setBusy] = useState(false);
  // 저장할 칸(field)은 값과 함께 저장소에 보관되므로, 칸을 옮겨도 다른 칸에 잘못 저장되지 않는다.
  const autosave = useAutosave(async (value, field) => {
    await api("/api/l4", { action: "save", field, value });
  });
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  useEffect(() => {
    api<L4View>("/api/l4").then((v) => {
      setView(v);
      const l4 = v.l4 ?? EMPTY_L4;
      setStep(l4.step || 1);
      setTexts({ question: l4.question, comparisonNote: l4.comparisonNote, draft: l4.draft, reflection: l4.reflection });
      setAuthor(v.members[0] ?? "");
    });
  }, []);

  if (!me || !view) return <Loading />;
  if (me.activeLesson !== 4) return <NotActive code={me.code} badge={BADGE} />;

  const l4 = view.l4 ?? EMPTY_L4;
  const submitted = !!l4.submittedAt;

  async function act(body: Record<string, unknown>) {
    if (busy) return false;
    const stream = body.action === "chat" || body.action === "review"
      ? (text:string) => setPreview({expert:body.expert,action:body.action,text})
      : undefined;
    setBusy(true);
    setError("");
    try {
      await autosave.flush();
      const v = await api<L4View>("/api/l4", body, stream);
      setView(v);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setPreview(null);
      setBusy(false);
    }
  }

  function edit(field: TextField, value: string) {
    setTexts((t) => ({ ...t, [field]: value }));
    autosave.schedule(value, field);
  }

  async function goStep(n: number) {
    await autosave.flush();
    setStep(n);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    void api("/api/l4", { action: "step", step: n }).catch(() => {});
  }

  const done = [
    !!l4.question.trim() || !!texts.question.trim(),
    l4.messages.some((m) => m.mode === "l4-compare"),
    l4.links.length > 0 && l4.ranking.length === 3,
    l4.messages.filter((m) => m.mode === "l4-review" && m.role === "expert").length >= 2,
    submitted,
  ];

  const common = { view, l4, texts, edit, act, busy, preview, author, setAuthor, submitted, goStep };

  return (
    <StudentShell badge={BADGE} code={me.code}>
      <nav className="s-tabs" aria-label="4차시 단계">
        {L4_STEPS.map((label, i) => {
          const isDone = done[i] && step !== i + 1;
          return (
            <button
              key={label}
              className={`s-tab${step === i + 1 ? " active" : ""}${isDone ? " done" : ""}`}
              aria-current={step === i + 1 ? "step" : undefined}
              onClick={() => goStep(i + 1)}
            >
              <span className="s-step-no">{i + 1}</span> {label}
              {isDone && <span className="s-tab-done">완료</span>}
            </button>
          );
        })}
      </nav>
      <div className="s-progress" role="img" aria-label={`전체 5단계 중 ${done.filter(Boolean).length}단계 완료`}>
        <span>
          {done.filter(Boolean).length}/{L4_STEPS.length} 완료
        </span>
        <span className="bar" aria-hidden>
          <span style={{ width: `${(done.filter(Boolean).length / L4_STEPS.length) * 100}%` }} />
        </span>
      </div>
      {step === 1 && <StepContinue {...common} />}
      {step === 2 && <StepCompare {...common} />}
      {step === 3 && <StepLink {...common} />}
      {step === 4 && <StepWrite {...common} />}
      {step === 5 && <StepWrap {...common} />}
      <div className="s-between" style={{ marginTop: 10 }}>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
        <span className="s-muted">
          {shortId(view.pairId)}조, {view.members.join(", ")}
          {view.aiMode === "mock" ? ", 시연 응답 모드" : ""}
        </span>
      </div>
      {error && <p className="s-error" role="alert">{error}</p>}
    </StudentShell>
  );
}

interface StepProps {
  view: L4View;
  l4: L4Pair;
  texts: Record<TextField, string>;
  edit: (field: TextField, value: string) => void;
  act: (body: Record<string, unknown>) => Promise<boolean>;
  busy: boolean;
  preview: {expert:unknown; action:unknown; text:string} | null;
  author: string;
  setAuthor: (c: string) => void;
  submitted: boolean;
  goStep: (n: number) => void;
}

function ExpertIcon({ id }: { id: ExpertId }) {
  return <Icon name={EXPERTS[id].icon} className={`expert-${id}`} />;
}

function AuthorToggle({ members, author, setAuthor }: { members: string[]; author: string; setAuthor: (c: string) => void }) {
  return (
    <div className="s-row">
      <span className="s-muted">지금 입력하는 사람</span>
      <div className="s-author" role="radiogroup" aria-label="입력하는 학생">
        {members.map((m) => (
          <button key={m} role="radio" aria-checked={author === m} className={author === m ? "active" : ""} onClick={() => setAuthor(m)}>
            {m}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 짝 두 사람의 3차시 대화. 3차시에는 서로 볼 수 없었으므로 여기서 처음 함께 본다. */
function L3Talks({ view }: { view: L4View }) {
  const codes = view.members.filter((c) => view.l3Talks?.[c]);
  if (!codes.length) return null;
  return (
    <div className="s-section">
      <h2>3차시 대화 함께 보기</h2>
      <p className="s-hint">3차시에는 각자 혼자 전문가를 만났어요. 짝이 어떤 질문을 했고 어떤 답을 들었는지 함께 읽어 보세요.</p>
      {codes.map((code) => {
        const t = view.l3Talks[code];
        return (
          <details key={code} className="s-box" style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>{code} 학생의 3차시 대화 ({t.messages.filter((m) => m.role === "student").length}개 질문)</summary>
            {EXPERT_IDS.map((e) => {
              const msgs = t.messages.filter((m) => m.expert === e);
              if (!msgs.length) return null;
              return (
                <div key={e} style={{ marginTop: 12 }}>
                  <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>
                    <ExpertIcon id={e} /> {EXPERTS[e].name} {EXPERTS[e].title}
                  </h3>
                  <div className="s-chat" style={{ maxHeight: 360 }}>
                    {msgs.map((m) => (
                      <div key={m.id} className={`s-msg ${m.role}`}>
                        <div className="who">{m.role === "student" ? `${code} 질문` : `${EXPERTS[e].name} ${EXPERTS[e].honorific}`}</div>
                        {m.role === "expert" ? studentAnswer(m.text) : m.text}
                      </div>
                    ))}
                  </div>
                  {t.summaries[e]?.text.trim() && <p className="s-muted" style={{ margin: "6px 0 0" }}>한 줄 정리: {t.summaries[e]!.text}</p>}
                </div>
              );
            })}
          </details>
        );
      })}
    </div>
  );
}

/* ① 이어가기 */
function StepContinue({ view, texts, edit, goStep, submitted }: StepProps) {
  const l3 = view.l3;
  return (
    <>
      <p className="s-kicker">STEP 01 탐구 이어가기</p>
      <h1 className="s-title">전쟁의 원인들은 서로 어떻게 연결되어 있을까?</h1>
      <p className="s-lead">지난 시간에 각자 전문가들과 나눈 이야기를 함께 살펴보고, 두 사람이 탐구를 이어가 보세요.</p>

      <div className="s-box">
        <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>지난 시간의 우리 생각</h2>
        {l3Lines(l3, "first").length ? (
          l3Lines(l3, "first").map((r, i) => (
            <p key={i} className="s-quote">
              {r.code && <span className="s-muted">{r.code} </span>}&ldquo;{r.text}&rdquo;
            </p>
          ))
        ) : (
          <p className="s-muted">3차시 기록이 없습니다.</p>
        )}
        {l3?.demo && <p className="s-muted" style={{ margin: "6px 0 0" }}>시연용 3차시 기록입니다.</p>}
      </div>

      <div className="s-section">
        <h2>지난 시간에 만난 전문가</h2>
        <div className="s-experts">
          {EXPERT_IDS.map((id) => (
            <div key={id} className="s-expert">
              <div>
                <ExpertIcon id={id} />
              </div>
              <div className="name">{EXPERTS[id].label}</div>
              <div className="sub">{l3?.visited.includes(id) ? "방문함" : "방문 기록 없음"}</div>
              {l3Lines(l3, id).map((r, i) => (
                <p key={i} className="s-muted" style={{ margin: "8px 0 0", textAlign: "left" }}>
                  {r.code ? `${r.code}: ` : ""}
                  {r.text}
                </p>
              ))}
            </div>
          ))}
        </div>
      </div>

      <L3Talks view={view} />

      <div className="s-section">
        <h2>오늘 더 알아보고 싶은 것은 무엇인가요?</h2>
        <textarea
          className="s-textarea"
          rows={3}
          aria-label="오늘 더 알아보고 싶은 것"
          placeholder="예: 경제적 위기와 민족주의는 어떻게 연결되었을까?"
          value={texts.question}
          disabled={submitted}
          onChange={(e) => edit("question", e.target.value)}
        />
      </div>
      <div className="s-section">
        <button className="btn-primary" onClick={() => goStep(2)}>
          관점 비교 시작하기 →
        </button>
      </div>
    </>
  );
}

/* ② 관점 비교 */
function StepCompare({ view, l4, texts, edit, act, busy, preview, author, setAuthor, submitted, goStep }: StepProps) {
  const [expert, setExpert] = useState<ExpertId>("politics");
  const [input, setInput] = useState("");
  const chatRef = useRef<HTMLDivElement>(null);
  const messages = l4.messages.filter((m) => m.mode === "l4-compare" && m.expert === expert);
  const turns = messages.filter((m) => m.role === "student").length;
  const left = view.maxTurns - turns;

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight });
  }, [messages.length, expert, preview]);

  async function send() {
    const ok = await act({ action: "chat", expert, text: input, author });
    if (ok) setInput("");
  }

  return (
    <>
      <p className="s-kicker">STEP 02 서로 다른 관점 비교하기</p>
      <h1 className="s-title">전문가들은 왜 다르게 설명할까?</h1>
      <p className="s-lead">세 전문가의 설명을 나란히 놓고 어떤 점이 다른지, 한 전문가의 설명만으로 전쟁이 일어난 이유를 모두 설명할 수 있는지 짝과 이야기해 보세요.</p>

      <table className="s-table">
        <thead>
          <tr>
            <th style={{ width: 130 }}>전문가</th>
            <th>주요 설명</th>
          </tr>
        </thead>
        <tbody>
          {EXPERT_IDS.map((id) => (
            <tr key={id}>
              <td>
                <ExpertIcon id={id} /> {EXPERTS[id].label}
              </td>
              <td>
                <div className="s-muted">주요 설명 예시</div>
                <div>{EXPERTS[id].defaultSummary}</div>
                {l3Lines(view.l3, id).length > 0 && (
                  <>
                    <div className="s-muted" style={{ marginTop: 8 }}>3차시 우리 정리{view.l3?.demo ? " (시연 기록)" : ""}</div>
                    {l3Lines(view.l3, id).map((r, i) => (
                      <div key={i}>
                        {r.code && <span className="s-muted">{r.code} </span>}
                        {r.text}
                      </div>
                    ))}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="s-box s-guide s-section">
        <h2><Icon name="message" /> 탐구 안내</h2>
        <p className="s-quote">&ldquo;{L4_GUIDE.compare}&rdquo;</p>
      </div>

      <div className="s-section">
        <h2>다시 대화하고 싶은 전문가 선택</h2>
        <div className="s-experts">
          {EXPERT_IDS.map((id) => {
            const used = l4.messages.filter((m) => m.mode === "l4-compare" && m.expert === id && m.role === "student").length;
            return (
              <button key={id} className={`s-expert${expert === id ? " selected" : ""}`} disabled={busy} onClick={() => setExpert(id)} aria-pressed={expert === id}>
                <div>
                  <ExpertIcon id={id} />
                </div>
                <div className="name">{EXPERTS[id].label}</div>
                <div className="sub">{EXPERTS[id].name} {EXPERTS[id].honorific}</div>
                <div className="sub">
                  질문 {used}/{view.maxTurns}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="s-box s-section">
        <div className="s-between" style={{ marginBottom: 10 }}>
          <div>
            <strong>
              <ExpertIcon id={expert} /> {EXPERTS[expert].name} {EXPERTS[expert].title}
            </strong>
            <div className="s-muted">{EXPERTS[expert].focus}</div>
          </div>
          <span className="s-chip">AI 전문가</span>
        </div>
        <div className="s-chat" ref={chatRef} role="log" aria-live="polite" aria-label={`${EXPERTS[expert].name} ${EXPERTS[expert].honorific}와 나눈 대화`} tabIndex={0}>
          {messages.length === 0 && <p className="s-muted">아직 대화가 없습니다. 두 사람이 상의한 질문을 보내 보세요.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`s-msg ${m.role}`}>
              <div className="who">{m.role === "student" ? `${m.author} 우리 질문` : `${EXPERTS[m.expert].name} ${EXPERTS[m.expert].honorific}`}</div>
              {m.text}
            </div>
          ))}
          {preview?.action === "chat" && preview.expert === expert ? (
            <div className="s-msg expert">
              <div className="who">{EXPERTS[expert].name} {EXPERTS[expert].honorific} · 작성 중</div>
              {preview.text}
            </div>
          ) : busy && (
            <div className="s-typing" role="status">
              <span className="sr-only">전문가가 답을 쓰는 중…</span>
              <i aria-hidden />
              <i aria-hidden />
              <i aria-hidden />
            </div>
          )}
        </div>
        {!submitted && left > 0 && (
          <div style={{ marginTop: 12 }}>
            <button className="btn-ghost" style={{ marginBottom: 8 }} onClick={() => setInput(L4_GUIDE.compareExample)}>
              질문 예시: {L4_GUIDE.compareExample}
            </button>
            <textarea
              className="s-textarea"
              rows={3}
              style={{ minHeight: 80 }}
              aria-label="전문가에게 보낼 질문"
              aria-describedby="send-hint"
              placeholder="두 학생이 상의한 질문이나 반론을 입력해 보세요."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (isSubmitShortcut(e) && !busy && input.trim()) void send();
              }}
            />
            <p id="send-hint" className="s-hint" style={{ margin: "4px 2px 0" }}>
              Ctrl+Enter(맥은 ⌘+Enter)로도 보낼 수 있어요. 보내기 전에 짝과 함께 읽어 보세요.
            </p>
            <div className="s-between" style={{ marginTop: 8 }}>
              <AuthorToggle members={view.members} author={author} setAuthor={setAuthor} />
              <button className="btn-secondary btn-small" onClick={send} disabled={busy || !input.trim()}>
                {busy ? "보내는 중…" : `보내기 (남은 질문 ${left})`}
              </button>
            </div>
          </div>
        )}
        {left <= 0 && <p className="s-muted" style={{ marginTop: 10 }}>이 전문가와의 질문을 모두 사용했습니다. 다른 전문가와도 대화해 보세요.</p>}
      </div>

      <div className="s-section">
        <h2>비교하며 알게 된 점</h2>
        <p id="compare-hint" className="s-hint" style={{ margin: "0 2px 6px" }}>
          세 전문가의 설명은 어떤 점이 달랐나요? 한 전문가의 설명만으로 전쟁이 일어난 이유를 모두 설명할 수 있었을까요? 두 사람이 이야기한 내용을 적어 보세요.
        </p>
        <textarea
          className="s-textarea"
          rows={4}
          aria-label="비교하며 알게 된 점"
          aria-describedby="compare-hint"
          placeholder="두 사람이 이야기한 내용을 적어 보세요."
          value={texts.comparisonNote}
          disabled={submitted}
          onChange={(e) => edit("comparisonNote", e.target.value)}
        />
      </div>
      <div className="s-nav">
        <button className="btn-secondary" onClick={() => goStep(1)}>
          ← 이전
        </button>
        <button className="btn-primary" onClick={() => goStep(3)}>
          원인들의 관계 살펴보기 →
        </button>
      </div>
    </>
  );
}

/* ③ 원인 연결 */
function StepLink({ view, l4, act, busy, submitted, goStep }: StepProps) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [reason, setReason] = useState("");
  const [rank, setRank] = useState<(ExpertId | "")[]>(() => (l4.ranking.length === 3 ? [...l4.ranking] : ["", "", ""]));
  const reviewStarted = l4.messages.some((m) => m.mode === "l4-review");
  const grouped = useMemo(
    () => EXPERT_IDS.map((id) => ({ id, items: view.factors.filter((f) => f.category === id) })),
    [view.factors],
  );

  async function add() {
    const ok = await act({ action: "addLink", a, b, reason });
    if (ok) {
      setA("");
      setB("");
      setReason("");
    }
  }

  async function setRankAt(i: number, value: ExpertId | "") {
    const next = [...rank];
    // 같은 관점을 두 번 고르면 다른 칸을 비운다.
    next.forEach((v, j) => {
      if (j !== i && v && v === value) next[j] = "";
    });
    next[i] = value;
    setRank(next);
    if (next.every(Boolean)) await act({ action: "ranking", ranking: next });
  }

  const factorSelect = (value: string, set: (v: string) => void, label: string) => (
    <label className="s-grow" style={{ display: "grid", gap: 6 }}>
      <span className="s-muted">{label}</span>
      <select className="s-select" value={value} onChange={(e) => set(e.target.value)} disabled={submitted}>
        <option value="">선택하세요</option>
        {grouped.map((g) => (
          <optgroup key={g.id} label={EXPERTS[g.id].label}>
            {g.items.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <p className="s-kicker">STEP 03 복합 인과관계 구성하기</p>
      <h1 className="s-title">전쟁의 원인들은 어떻게 연결되었을까?</h1>
      <p className="s-lead">두 사람이 토론하여 원인 사이의 관계를 선택하고, 연결 이유를 설명해 보세요.</p>

      <div className="s-section">
        <h2>우리의 인과관계 지도</h2>
        {l4.links.length === 0 && <p className="s-muted">아직 연결한 관계가 없습니다.</p>}
        {l4.links.map((l) => (
          <div key={l.id} className="s-link-item">
            <div>
              <strong>
                {factorLabel(view.factors, l.a)} → {factorLabel(view.factors, l.b)}
              </strong>
              {l.reason && <div className="s-muted">{l.reason}</div>}
            </div>
            {!submitted && (
              <button className="btn-ghost btn-small" aria-label={`${factorLabel(view.factors, l.a)}에서 ${factorLabel(view.factors, l.b)}로 가는 관계 지우기`}
                onClick={() => act({ action: "removeLink", id: l.id })}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      {!submitted && (
        <div className="s-box s-section">
          <div className="s-row" style={{ alignItems: "flex-end" }}>
            {factorSelect(a, setA, "원인 A")}
            <span style={{ paddingBottom: 12 }} aria-hidden>
              →
            </span>
            {factorSelect(b, setB, "영향받는 요인 B")}
          </div>
          <input
            className="s-input"
            style={{ marginTop: 10 }}
            aria-label="연결한 이유와 근거"
            placeholder="연결한 이유와 근거 (예: 실업이 늘자 극단적인 주장을 하는 정당의 지지가 늘었다)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button className="btn-secondary" style={{ width: "100%", marginTop: 10 }} disabled={busy || !a || !b} onClick={add}>
            ＋ 관계 추가하기
          </button>
        </div>
      )}

      <div className="s-box s-guide s-section">
        <h2><Icon name="message" /> 탐구 안내</h2>
        <p className="s-quote">&ldquo;{L4_GUIDE.link}&rdquo;</p>
      </div>

      <div className="s-section">
        <h2>우리 설명에서 중요한 관점 순위</h2>
        <p className="s-muted" style={{ marginTop: 0 }}>
          가장 중요하다고 생각하는 관점부터 고르세요. 다음 단계에서 3위 → 2위 관점의 전문가에게 초안을 보여주고 반론을 듣습니다.
        </p>
        <div className="s-rank">
          {[0, 1, 2].map((i) => (
            <label key={i} style={{ display: "grid", gap: 6 }}>
              <span className="s-muted">{i + 1}위</span>
              <select
                className="s-select"
                value={rank[i]}
                disabled={submitted || reviewStarted}
                onChange={(e) => setRankAt(i, e.target.value as ExpertId | "")}
              >
                <option value="">선택</option>
                {EXPERT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {EXPERTS[id].label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {reviewStarted && <p className="s-muted">전문가 검토를 시작해서 순위를 바꿀 수 없습니다.</p>}
        {l4.ranking.length === 3 && !reviewStarted && <p className="s-ok">순위를 저장했습니다.</p>}
      </div>

      <div className="s-nav">
        <button className="btn-secondary" onClick={() => goStep(2)}>
          ← 이전
        </button>
        <button className="btn-primary" onClick={() => goStep(4)}>
          공동 설명문 작성하기 →
        </button>
      </div>
    </>
  );
}

/* ④ 공동 글쓰기 */
function StepWrite({ view, l4, texts, edit, act, busy, preview, author, setAuthor, submitted, goStep }: StepProps) {
  const reviewer = nextReviewer(l4);
  const reviews = l4.messages.filter((m) => m.mode === "l4-review" && m.role === "expert");
  const order = l4.ranking.length === 3 ? [l4.ranking[2], l4.ranking[1]] : [];

  return (
    <>
      <p className="s-kicker">STEP 04 공동 설명문 작성</p>
      <h1 className="s-title">우리의 역사적 설명을 완성해 보세요.</h1>

      <div className="s-box">
        <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>탐구 질문</h2>
        <p className="s-quote">&ldquo;{WW2_QUESTION}&rdquo;</p>
        <p className="s-muted" style={{ margin: "6px 0 0" }}>
          {L4_GUIDE.writingIntro}
        </p>
      </div>

      <div className="s-section">
        <textarea
          className="s-textarea"
          rows={10}
          aria-label="우리 조의 공동 설명문"
          placeholder={L4_GUIDE.writingPlaceholder}
          value={texts.draft}
          disabled={submitted}
          onChange={(e) => edit("draft", e.target.value)}
        />
        <div className="s-between" style={{ marginTop: 4 }}>
          <span className="s-muted">작성 글자 수</span>
          <span className="s-muted">{texts.draft.length}자</span>
        </div>
      </div>

      <div className="s-box s-guide s-section">
        <h2>글쓰기 점검 질문</h2>
        <p className="s-quote">&ldquo;{L4_GUIDE.writingCheck}&rdquo;</p>
      </div>

      <div className="s-section">
        <h2>전문가에게 초안 보여주기</h2>
        {order.length === 0 ? (
          <div className="s-box">
            <p style={{ margin: 0 }}>원인 연결 단계에서 관점 순위를 먼저 정해 주세요.</p>
            <button className="btn-ghost" style={{ marginTop: 10 }} onClick={() => goStep(3)}>
              ③ 원인 연결로 가기
            </button>
          </div>
        ) : (
          <>
            <p className="s-muted" style={{ marginTop: 0 }}>
              우리가 덜 중요하게 본 관점의 전문가부터 초안을 보여주고 반론을 들어 봅니다. 의견을 읽은 뒤 초안을 고쳐 써 보세요.
            </p>
            {order.map((id, i) => {
              const r = reviews.find((m) => m.expert === id);
              return (
                <div key={id} className="s-box">
                  <div className="s-between">
                    <strong>
                      {i + 1}. <ExpertIcon id={id} /> {EXPERTS[id].name} {EXPERTS[id].title}
                      <span className="s-muted"> ({i === 0 ? "3위" : "2위"} 관점)</span>
                    </strong>
                    {r ? <span className="s-chip ok">검토 받음</span> : <span className="s-chip">대기</span>}
                  </div>
                  {r && (
                    <div className="s-msg expert" style={{ marginTop: 10, maxWidth: "100%" }}>
                      <div className="who">{fmtTime(r.at)}</div>
                      {r.text}
                    </div>
                  )}
                  {preview?.action === "review" && preview.expert === id && (
                    <div className="s-msg expert" role="status">{preview.text}</div>
                  )}
                  {!r && reviewer === id && !submitted && (
                    <div className="s-between" style={{ marginTop: 10 }}>
                      <AuthorToggle members={view.members} author={author} setAuthor={setAuthor} />
                      <button
                        className="btn-secondary btn-small"
                        disabled={busy || texts.draft.trim().length < 30}
                        onClick={() => act({ action: "review", expert: id, author })}
                      >
                        {busy ? "검토 중…" : `${EXPERTS[id].name} ${EXPERTS[id].honorific}에게 보여주기`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {texts.draft.trim().length < 30 && !submitted && <p className="s-muted">초안을 30자 이상 쓰면 보여줄 수 있습니다.</p>}
          </>
        )}
      </div>

      <div className="s-nav">
        <button className="btn-secondary" onClick={() => goStep(3)}>
          ← 이전
        </button>
        <button className="btn-primary" onClick={() => goStep(5)}>
          Wrap-up으로 이동 →
        </button>
      </div>
    </>
  );
}

/* ⑤ Wrap-up */
function StepWrap({ view, l4, texts, edit, act, busy, submitted, goStep }: StepProps) {
  const [copied, setCopied] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const finalText = l4.finalText ?? texts.draft;

  async function submit() {
    const ok = await confirm({
      title: "설명문을 제출할까요?",
      body: (
        <>
          <p>제출하면 우리 조 두 사람 모두 더 이상 고칠 수 없습니다.</p>
          <p>짝과 함께 마지막으로 한 번 더 읽어 보세요.</p>
        </>
      ),
      confirmLabel: "제출하기",
      cancelLabel: "더 고쳐 쓸게요",
    });
    if (!ok) return;
    await act({ action: "submit" });
  }

  async function copy() {
    const text = [
      `[${shortId(view.pairId)}조 4차시 탐구 결과]`,
      `처음 생각: ${view.l3?.firstThought ?? ""}`,
      `최종 공동 설명문: ${finalText}`,
      `새롭게 고려한 관점: ${texts.reflection}`,
    ].join("\n\n");
    if (await copyText(text)) {
      setCopied(true);
      toast("탐구 결과를 복사했습니다.", "ok");
    } else {
      toast("복사하지 못했습니다. 글을 직접 선택해서 복사해 주세요.", "error");
    }
  }

  return (
    <>
      <p className="s-kicker">STEP 05 Wrap-up</p>
      <h1 className="s-title">우리의 생각은 어떻게 달라졌을까?</h1>

      <div className="s-two">
        <div className="s-box">
          <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>3차시 처음 생각</h2>
          <p className="s-pre">{view.l3?.firstThought || "기록 없음"}</p>
        </div>
        <div className="s-box">
          <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>최종 공동 설명문</h2>
          <p className="s-pre">{finalText.trim() ? finalText : "아직 공동 설명문이 작성되지 않았습니다."}</p>
        </div>
      </div>

      <div className="s-section">
        <h2>새롭게 고려하게 된 관점은 무엇인가요?</h2>
        <textarea
          className="s-textarea"
          rows={4}
          aria-label="새롭게 고려하게 된 관점"
          placeholder="전문가와 대화하면서 새롭게 생각한 내용이나 처음 생각에서 달라진 부분을 적어 보세요."
          value={texts.reflection}
          onChange={(e) => edit("reflection", e.target.value)}
        />
      </div>

      <div className="s-box s-section">
        <h2 style={{ margin: "0 0 4px" }}><Icon name="info" /> 다음 시간 안내</h2>
        <p style={{ margin: 0 }}>다음 시간에는 현대 전쟁에 대해 다시 생각하고, 새로운 전쟁 사례를 분석하게 됩니다.</p>
      </div>

      <div className="s-section" style={{ display: "grid", gap: 10 }}>
        {submitted ? (
          <p className="s-ok" role="status">{fmtTime(l4.submittedAt)}에 설명문을 제출했습니다.</p>
        ) : (
          <>
            <button className="btn-primary" disabled={busy || finalText.trim().length < 30} onClick={submit}>
              {busy ? "제출하는 중…" : "설명문 제출하기"}
            </button>
            {finalText.trim().length < 30 && <p className="s-hint" style={{ margin: 0 }}>공동 설명문을 30자 이상 쓰면 제출할 수 있어요. ({finalText.trim().length}/30)</p>}
          </>
        )}
        <button className="btn-secondary" onClick={copy}>
          {copied ? "복사했습니다" : "탐구 결과 복사"}
        </button>
        {!submitted && (
          <button className="btn-ghost" style={{ justifySelf: "start" }} onClick={() => goStep(4)}>
            ← 공동 글쓰기로 돌아가기
          </button>
        )}
      </div>

      {submitted && view.boardPublished && <Board />}
    </>
  );
}

function Board() {
  const [posts, setPosts] = useState<{ pairId: string; text: string; tags: ExpertId[]; mine: boolean }[] | null>(null);
  useEffect(() => {
    api<{ posts: typeof posts }>("/api/l4/board")
      .then((r) => setPosts(r.posts))
      .catch(() => setPosts([]));
  }, []);
  if (!posts) return null;
  return (
    <div className="s-section">
      <h2>다른 조의 설명문</h2>
      {posts.length === 0 && <p className="s-muted">아직 제출된 설명문이 없습니다.</p>}
      {posts.map((p) => (
        <div key={p.pairId} className="s-box">
          <div className="s-between">
            <strong>
              {shortId(p.pairId)}조{p.mine ? " (우리 조)" : ""}
            </strong>
            <span>
              {p.tags.map((t) => (
                <span key={t} className="s-chip" style={{ marginLeft: 6 }}>
                  {EXPERTS[t].label}
                </span>
              ))}
            </span>
          </div>
          <p className="s-pre" style={{ marginTop: 8 }}>
            {p.text}
          </p>
        </div>
      ))}
    </div>
  );
}
