"use client";

import { studentAnswer } from "@/lib/studentAnswer";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { EXPERTS, L3_GUIDE, L3_STEPS, WW2_QUESTION, shortId } from "@/lib/constants";
import { api, isSubmitShortcut, useAutosave, useLeaveWarning } from "@/lib/client";
import { useConfirm } from "@/components/Feedback";
import { SaveState } from "@/components/Status";
import { Icon } from "@/components/Icon";
import { l3Asked, l3Participants, l3Ready } from "@/lib/logic";
import { useMe } from "@/lib/useMe";
import type { CardInfo } from "@/lib/cards";
import { EXPERT_IDS, type ChatMessage, type ExpertId, type L3Pair } from "@/lib/types";

const BADGE = "3차시 전문가 대화";

interface L3View {
  pairId: string;
  me: string;
  members: string[];
  l3: L3Pair | null;
  cards: Record<string, CardInfo>;
  maxTurns: number;
  aiMode: "claude" | "gemini" | "mock";
}

/** 자동 저장 칸 이름: "first:2101" 또는 "summary:2101:politics" */
type SaveKey = string;

export default function Lesson3() {
  const { data: me } = useMe();
  const [view, setView] = useState<L3View | null>(null);
  const [step, setStep] = useState(1);
  const [expert, setExpert] = useState<ExpertId | null>(null);
  const [author, setAuthor] = useState("");
  // 입력 중인 글. 서버 값보다 앞서므로, 칸마다 처음 한 번만 서버 값으로 채운다.
  const [texts, setTexts] = useState<Record<SaveKey, string>>({});
  const seeded = useRef(new Set<SaveKey>());
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{expert:unknown; action:unknown; text:string} | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const autosave = useAutosave(async (value, key) => {
    const [kind, code, exp] = key.split(":");
    if (kind === "first") await api("/api/l3", { action: "firstThought", author: code, value });
    else await api("/api/l3", { action: "summary", author: code, expert: exp, value });
  });
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  const absorb = useCallback((v: L3View) => {
    setView(v);
    setTexts((t) => {
      const next = { ...t };
      for (const [code, w] of Object.entries(v.l3?.firstThoughts ?? {})) {
        const k = `first:${code}`;
        if (!seeded.current.has(k)) {
          seeded.current.add(k);
          next[k] = w.text;
        }
      }
      for (const [code, rec] of Object.entries(v.l3?.summariesBy ?? {})) {
        for (const e of EXPERT_IDS) {
          const k = `summary:${code}:${e}`;
          if (rec[e] && !seeded.current.has(k)) {
            seeded.current.add(k);
            next[k] = rec[e]!.text;
          }
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    api<L3View>("/api/l3").then((v) => {
      absorb(v);
      const l3 = v.l3;
      setStep(l3?.submittedAt ? 5 : (l3?.step ?? 1));
      if (l3?.expert) setExpert(l3.expert);
      setAuthor(v.me);
    });
  }, [absorb]);

  // 짝이 다른 기기에서 쓴 대화와 글도 보이도록 가끔 다시 불러온다.
  useEffect(() => {
    const t = setInterval(() => {
      if (busyRef.current || document.hidden) return;
      api<L3View>("/api/l3").then(absorb).catch(() => {});
    }, 8000);
    return () => clearInterval(t);
  }, [absorb]);

  if (!me || !view) return <Loading />;
  if (me.activeLesson !== 3) return <NotActive code={me.code} badge={BADGE} />;

  const l3 = view.l3;
  const submitted = !!l3?.submittedAt;
  const chatStarted = (l3?.messages ?? []).some((m) => m.role === "student");

  async function act(body: Record<string, unknown>) {
    if (busy) return false;
    const stream = body.action === "chat" || body.action === "review"
      ? (text:string) => setPreview({expert:body.expert,action:body.action,text})
      : undefined;
    setBusy(true);
    busyRef.current = true;
    setError("");
    try {
      await autosave.flush();
      absorb(await api<L3View>("/api/l3", body, stream));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setPreview(null);
      setBusy(false);
      busyRef.current = false;
    }
  }

  function edit(key: SaveKey, value: string) {
    seeded.current.add(key);
    setTexts((t) => ({ ...t, [key]: value }));
    autosave.schedule(value, key);
  }

  async function go(n: number, e?: ExpertId) {
    await autosave.flush();
    setStep(n);
    if (e) setExpert(e);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    void api("/api/l3", { action: "step", step: n, ...(e ? { expert: e } : {}) }).catch(() => {});
  }

  async function openExpert(e: ExpertId) {
    await autosave.flush();
    const ok = await act({ action: "openExpert", expert: e });
    if (ok) {
      setExpert(e);
      setStep(3);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const hasFirst = Object.values(l3?.firstThoughts ?? {}).some((f) => f.text.trim()) || view.members.some((c) => texts[`first:${c}`]?.trim());
  const met = EXPERT_IDS.filter((e) => l3Asked(l3, e) > 0);
  const done = [hasFirst, met.length > 0, met.length === 3, l3 ? !l3Ready(l3, view.members) : false, submitted];

  const common = { view, l3, texts, edit, act, busy, preview, author, setAuthor, submitted, go, openExpert, expert, chatStarted };

  return (
    <StudentShell badge={BADGE} code={me.code}>
      <nav className="s-tabs" aria-label="3차시 단계">
        {L3_STEPS.map((label, i) => {
          const n = i + 1;
          const needsExpert = n === 3 || n === 4;
          const isDone = done[i] && step !== n;
          return (
            <button
              key={label}
              className={`s-tab${step === n ? " active" : ""}${isDone ? " done" : ""}`}
              aria-current={step === n ? "step" : undefined}
              disabled={needsExpert && !expert}
              onClick={() => go(n)}
            >
              <span className="s-step-no">{n}</span> {label}
              {isDone && <span className="s-tab-done">완료</span>}
            </button>
          );
        })}
      </nav>
      <div className="s-progress" role="img" aria-label={`세 전문가 가운데 ${met.length}명을 만났습니다`}>
        <span>전문가 {met.length}/3 만남</span>
        <span className="bar" aria-hidden>
          <span style={{ width: `${(met.length / 3) * 100}%` }} />
        </span>
      </div>

      {step === 1 && <StepFirst {...common} />}
      {step === 2 && <StepChoose {...common} />}
      {step === 3 && expert && <StepChat {...common} expert={expert} />}
      {step === 4 && expert && <StepSummary {...common} expert={expert} />}
      {step === 5 && <StepSubmit {...common} />}

      <div className="s-between" style={{ marginTop: 10 }}>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
        <span className="s-muted">
          {shortId(view.pairId)}조, {view.members.join(", ")}
          {view.aiMode === "mock" ? ", 시연 응답 모드" : ""}
        </span>
      </div>
      {error && (
        <p className="s-error" role="alert">
          {error}
        </p>
      )}
    </StudentShell>
  );
}

interface StepProps {
  view: L3View;
  l3: L3Pair | null;
  texts: Record<SaveKey, string>;
  edit: (key: SaveKey, value: string) => void;
  act: (body: Record<string, unknown>) => Promise<boolean>;
  busy: boolean;
  preview: {expert:unknown; action:unknown; text:string} | null;
  author: string;
  setAuthor: (c: string) => void;
  submitted: boolean;
  go: (n: number, e?: ExpertId) => Promise<void>;
  openExpert: (e: ExpertId) => Promise<void>;
  expert: ExpertId | null;
  chatStarted: boolean;
}

function ExpertIcon({ id }: { id: ExpertId }) {
  return <Icon name={EXPERTS[id].icon} className={`expert-${id}`} />;
}

function AuthorToggle({ members, author, setAuthor, label }: { members: string[]; author: string; setAuthor: (c: string) => void; label: string }) {
  if (members.length < 2) return null;
  return (
    <div className="s-row">
      <span className="s-muted">{label}</span>
      <div className="s-author" role="radiogroup" aria-label={label}>
        {members.map((m) => (
          <button key={m} role="radio" aria-checked={author === m} className={author === m ? "active" : ""} onClick={() => setAuthor(m)}>
            {m}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ① 첫 생각: 학생이 각자 혼자 쓴다. 짝의 글은 보이지 않는다. */
function StepFirst({ view, l3, texts, edit, author, setAuthor, submitted, go, chatStarted }: StepProps) {
  const key = `first:${author}`;
  const savedBefore = !!l3?.firstThoughts?.[author]?.text.trim();
  const locked = submitted || (chatStarted && savedBefore);
  const value = texts[key] ?? "";
  const partner = view.members.filter((c) => c !== author);
  return (
    <>
      <p className="s-kicker">STEP 01 첫 생각 쓰기</p>
      <h1 className="s-title">{WW2_QUESTION}</h1>
      <p className="s-lead">전문가를 만나기 전에, 지금의 내 생각을 각자 혼자 써 보세요. 짝의 글은 보지 않아요.</p>

      <div className="s-section">
        <AuthorToggle members={view.members} author={author} setAuthor={setAuthor} label="지금 쓰는 사람" />
        <h2 style={{ marginTop: 12 }}>{author} 학생의 첫 생각</h2>
        <p className="s-hint">{L3_GUIDE.firstThoughtPrompt}</p>
        <textarea
          className="s-textarea"
          rows={6}
          aria-label={`${author} 학생의 첫 생각`}
          placeholder={L3_GUIDE.firstThoughtPlaceholder}
          value={value}
          disabled={locked}
          onChange={(e) => edit(key, e.target.value)}
        />
        <p className="s-hint" style={{ margin: "4px 2px 0" }}>
          {locked ? "전문가와 대화를 시작해서 첫 생각은 그대로 남겨 둡니다." : `${value.trim().length}자. 대화를 시작하면 첫 생각은 고칠 수 없어요.`}
        </p>
        {partner.length > 0 && (
          <p className="s-muted" style={{ marginTop: 8 }}>
            {partner.map((c) => `${c} 학생: ${l3?.firstThoughts?.[c]?.text.trim() || texts[`first:${c}`]?.trim() ? "작성함" : "아직 쓰지 않음"}`).join(", ")}
            {view.members.length > 1 ? ". 짝도 쓰려면 위에서 쓰는 사람을 바꾸세요." : ""}
          </p>
        )}
      </div>
      <div className="s-section">
        <button className="btn-primary" disabled={!value.trim() && !savedBefore} onClick={() => go(2)}>
          전문가 고르러 가기 →
        </button>
      </div>
    </>
  );
}

/* ② 전문가 고르기 */
function StepChoose({ view, l3, busy, openExpert, go, expert: currentExpert }: StepProps) {
  return (
    <>
      <p className="s-kicker">STEP 02 전문가 고르기</p>
      <h1 className="s-title">누구를 먼저 만나 볼까요?</h1>
      <p className="s-lead">{L3_GUIDE.chooseIntro}</p>
      <div className="s-experts l3-experts">
        {EXPERT_IDS.map((id) => {
          const asked = l3Asked(l3, id);
          const left = view.maxTurns - asked;
          const summarized = Object.values(l3?.summariesBy ?? {}).some((s) => s[id]?.text.trim());
          return (
            <button
              key={id}
              className={`s-expert${currentExpert === id ? " selected" : ""}`}
              onClick={() => openExpert(id)}
              disabled={busy}
              aria-label={`${EXPERTS[id].name} ${EXPERTS[id].title} 만나기`}
            >
              <div>
                <ExpertIcon id={id} />
              </div>
              <div className="name">
                {EXPERTS[id].name} <span className="s-muted">{EXPERTS[id].label}</span>
              </div>
              <div className="sub">{EXPERTS[id].title}</div>
              <p className="l3-perspective">&ldquo;{EXPERTS[id].perspective}&rdquo;</p>
              <div className="sub">
                남은 질문 {Math.max(0, left)}/{view.maxTurns}
              </div>
              <div className="sub">{asked === 0 ? "아직 만나지 않음" : summarized ? "만남, 정리함" : "만남, 정리 전"}</div>
            </button>
          );
        })}
      </div>
      <div className="s-nav">
        <button className="btn-secondary" onClick={() => go(1)}>
          ← 첫 생각
        </button>
        <button className="btn-primary" onClick={() => go(5)}>
          모두 만났다면 제출하러 가기 →
        </button>
      </div>
    </>
  );
}

/** 전문가 답 아래의 근거 카드. 누르면 요약이 펼쳐지고, 열고 닫은 기록이 남는다. */
function EvidenceCards({ msg, view, author }: { msg: ChatMessage; view: L3View; author: string }) {
  const [open, setOpen] = useState<Record<string, number>>({});
  const ids = msg.cards ?? [];
  if (!ids.length) return null;

  const sources = new Map<string, string[]>();
  for (const id of ids) {
    const title = view.cards[id]?.sourceShort;
    if (title) sources.set(title, [...(sources.get(title) ?? []), id]);
  }

  function toggle(id: string) {
    const opened = open[id];
    if (opened) {
      setOpen((o) => {
        const n = { ...o };
        delete n[id];
        return n;
      });
      void api("/api/l3", { action: "cardView", op: "close", cardId: id, messageId: msg.id, author, ms: Date.now() - opened }).catch(() => {});
    } else {
      setOpen((o) => ({ ...o, [id]: Date.now() }));
      void api("/api/l3", { action: "cardView", op: "open", cardId: id, messageId: msg.id, author }).catch(() => {});
    }
  }

  return (
    <div className="l3-cards">
      <div className="l3-cards-row">
        <span className="s-hint">사료 출처</span>
        {Array.from(sources, ([title, group]) => (
          <button
            key={title}
            className={open[group[0]] ? "l3-cardref open" : "l3-cardref"}
            aria-expanded={!!open[group[0]]}
            onClick={() => group.forEach(toggle)}
          >
            {title}
          </button>
        ))}
      </div>
      {ids
        .filter((id) => open[id] && view.cards[id])
        .map((id) => {
          const c = view.cards[id];
          return (
            <div key={id} className="l3-card">
              <div className="head">
                <strong>{c.sourceShort}</strong>, {c.page}
              </div>
              <div className="tag">{c.tag}</div>
              <p>{c.summary}</p>
            </div>
          );
        })}
    </div>
  );
}

/* ③ 전문가와 대화 */
function StepChat({ view, l3, act, busy, preview, author, setAuthor, submitted, go, expert }: StepProps & { expert: ExpertId }) {
  const [input, setInput] = useState("");
  const chatRef = useRef<HTMLDivElement>(null);
  const messages = (l3?.messages ?? []).filter((m) => m.expert === expert);
  const asked = l3Asked(l3, expert);
  const left = view.maxTurns - asked;
  const e = EXPERTS[expert];

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight });
  }, [messages.length, expert, busy, preview]);

  async function send() {
    const ok = await act({ action: "chat", expert, text: input, author });
    if (ok) setInput("");
  }

  return (
    <>
      <p className="s-kicker">STEP 03 전문가와 대화</p>
      <h1 className="s-title">
        <ExpertIcon id={expert} /> {e.name} {e.title}
      </h1>
      <p className="s-lead">&ldquo;{e.perspective}&rdquo;</p>

      <div className="s-box s-section">
        <div className="s-between" style={{ marginBottom: 10 }}>
          <span className="s-muted">{L3_GUIDE.chatHint}</span>
          <span className="s-chip">
            질문 {asked}/{view.maxTurns}
          </span>
        </div>
        <div className="s-chat" ref={chatRef} role="log" aria-live="polite" aria-label={`${e.name} ${e.honorific}와 나눈 대화`} tabIndex={0}>
          {messages.map((m) => (
            <div key={m.id} className={`s-msg ${m.role}`}>
              <div className="who">{m.role === "student" ? `${m.author} 우리 질문` : `${e.name} ${e.honorific}`}</div>
              {m.role === "expert" ? studentAnswer(m.text) : m.text}
              {m.role === "expert" && <EvidenceCards msg={m} view={view} author={author} />}
            </div>
          ))}
          {preview?.action === "chat" && preview.expert === expert ? (
            <div className="s-msg expert">
              <div className="who">{EXPERTS[expert].name} {EXPERTS[expert].honorific} · 작성 중</div>
              {studentAnswer(preview.text, true)}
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
            <textarea
              className="s-textarea"
              rows={3}
              style={{ minHeight: 80 }}
              aria-label="전문가에게 보낼 질문"
              aria-describedby="send-hint"
              placeholder="두 사람이 상의한 질문을 입력해 보세요."
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
              onKeyDown={(ev) => {
                if (isSubmitShortcut(ev) && !busy && input.trim()) void send();
              }}
            />
            <p id="send-hint" className="s-hint" style={{ margin: "4px 2px 0" }}>
              Ctrl+Enter(맥은 ⌘+Enter)로도 보낼 수 있어요.
            </p>
            <div className="s-between" style={{ marginTop: 8 }}>
              <AuthorToggle members={view.members} author={author} setAuthor={setAuthor} label="지금 입력하는 사람" />
              <button className="btn-secondary btn-small" onClick={send} disabled={busy || !input.trim()}>
                {busy ? "보내는 중…" : `보내기 (남은 질문 ${left})`}
              </button>
            </div>
          </div>
        )}
        {left <= 0 && <p className="s-muted" style={{ marginTop: 10 }}>이 전문가에게 할 수 있는 질문을 모두 썼어요. 한 줄 정리로 넘어가세요.</p>}
      </div>
      <div className="s-nav">
        <button className="btn-secondary" onClick={() => go(2)}>
          ← 전문가 고르기
        </button>
        <button className="btn-primary" disabled={asked === 0} onClick={() => go(4, expert)}>
          {asked === 0 ? "질문을 하나 이상 해 보세요" : "대화 마치고 한 줄 정리하기 →"}
        </button>
      </div>
    </>
  );
}

/* ④ 한 줄 정리: 학생이 각자 쓴다. */
function StepSummary({ view, l3, texts, edit, author, setAuthor, submitted, go, expert }: StepProps & { expert: ExpertId }) {
  const key = `summary:${author}:${expert}`;
  const value = texts[key] ?? "";
  const e = EXPERTS[expert];
  const asked = l3Asked(l3, expert);
  const remaining = EXPERT_IDS.filter((x) => l3Asked(l3, x) === 0);
  return (
    <>
      <p className="s-kicker">STEP 04 한 줄 정리</p>
      <h1 className="s-title">
        <ExpertIcon id={expert} /> {e.name} {e.honorific}의 설명을 한 줄로
      </h1>
      <p className="s-lead">대화를 떠올리며 각자 한 문장으로 정리하세요. 두 사람의 문장은 4차시 관점 비교 표에 함께 들어가요.</p>
      {asked === 0 ? (
        <p className="s-muted">이 전문가에게 먼저 질문해 보세요.</p>
      ) : (
        <div className="s-section">
          <AuthorToggle members={view.members} author={author} setAuthor={setAuthor} label="지금 쓰는 사람" />
          <label className="s-field-label" style={{ marginTop: 12 }}>
            <span>{author} 학생의 한 줄 정리</span>
            <textarea
              className="s-textarea"
              rows={2}
              style={{ minHeight: 64 }}
              placeholder={L3_GUIDE.summaryStem}
              value={value}
              disabled={submitted}
              onChange={(ev) => edit(key, ev.target.value)}
            />
          </label>
          <p className="s-hint">예: {L3_GUIDE.summaryStem}</p>
        </div>
      )}
      <div className="s-nav">
        <button className="btn-secondary" onClick={() => go(3, expert)}>
          ← 대화 다시 보기
        </button>
        {remaining.length ? (
          <button className="btn-primary" onClick={() => go(2)}>
            다른 전문가 만나러 가기 ({3 - remaining.length}/3) →
          </button>
        ) : (
          <button className="btn-primary" onClick={() => go(5)}>
            제출하러 가기 →
          </button>
        )}
      </div>
    </>
  );
}

/* ⑤ 제출 */
function StepSubmit({ view, l3, act, busy, submitted, go }: StepProps) {
  const confirm = useConfirm();
  const problem = l3 ? l3Ready(l3, view.members) : "첫 생각을 먼저 써 주세요.";
  const who = l3 ? l3Participants(l3, view.members) : [];

  async function submit() {
    const ok = await confirm({
      title: "3차시 기록을 제출할까요?",
      body: <p>제출하면 대화와 한 줄 정리를 더 고칠 수 없어요. 4차시에 이 기록을 다시 불러와요.</p>,
      confirmLabel: "제출하기",
    });
    if (ok) await act({ action: "submit" });
  }

  return (
    <>
      <p className="s-kicker">STEP 05 제출</p>
      <h1 className="s-title">{submitted ? "제출했어요. 수고했어요!" : "세 전문가와의 대화를 정리했나요?"}</h1>
      <p className="s-lead">세 전문가를 모두 만나고, 각자 세 개의 한 줄 정리를 써야 제출할 수 있어요.</p>
      <table className="s-table">
        <thead>
          <tr>
            <th style={{ width: 130 }}>전문가</th>
            <th style={{ width: 70 }}>질문</th>
            <th>한 줄 정리</th>
          </tr>
        </thead>
        <tbody>
          {EXPERT_IDS.map((id) => (
            <tr key={id}>
              <td>
                <ExpertIcon id={id} /> {EXPERTS[id].name}
                <div className="s-muted">{EXPERTS[id].label}</div>
              </td>
              <td>{l3Asked(l3, id)}</td>
              <td>
                {(who.length ? who : view.members).map((c) => (
                  <div key={c}>
                    <span className="s-muted">{c}</span> {l3?.summariesBy?.[c]?.[id]?.text.trim() || <span className="s-muted">비어 있음</span>}
                  </div>
                ))}
                {!submitted && (
                  <button className="btn-ghost" onClick={() => go(l3Asked(l3, id) ? 4 : 3, id)} style={{ marginTop: 4 }}>
                    {l3Asked(l3, id) ? "정리 고치기" : "만나러 가기"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!submitted && (
        <div className="s-section">
          {problem && <p className="s-muted">{problem}</p>}
          <button className="btn-primary" disabled={!!problem || busy} onClick={submit}>
            3차시 기록 제출하기
          </button>
        </div>
      )}
    </>
  );
}
