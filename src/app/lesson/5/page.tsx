"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { ARGUMENT_FIELDS, ESSAY_GUIDE, MODERN_WAR_PLACEHOLDER, MODERN_WAR_PROMPT, MODERN_WAR_QUESTION } from "@/lib/constants";
import { api, fmtTime, useAutosave, useLeaveWarning } from "@/lib/client";
import { useConfirm } from "@/components/Feedback";
import { SaveState } from "@/components/Status";
import { useMe } from "@/lib/useMe";
import type { ArgumentFieldKey, L5Argument, Writing } from "@/lib/types";
import { Icon } from "@/components/Icon";

const BADGE = "5차시 사후 탐구";

interface L5View {
  code: string;
  individual: Writing | null;
  individualClosed: boolean;
  pre: Writing | null;
  caseStageOpen: boolean;
  argument: L5Argument | null;
  caseMaterial: { title: string; body: string } | null;
}

export default function Lesson5() {
  const { data: me } = useMe();
  const [view, setView] = useState<L5View | null>(null);
  const load = useCallback(async () => {
    const v = await api<L5View>("/api/l5");
    setView(v);
    return v;
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 두 번째 생각을 제출한 뒤 사례 논설문 단계가 열릴 때까지 기다리는 동안 다시 확인한다.
  const waitingForCase = !!view?.individual?.submittedAt && !view.argument;
  useEffect(() => {
    if (!waitingForCase) return;
    const t = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => clearInterval(t);
  }, [waitingForCase, load]);

  if (!me || !view) return <Loading />;
  if (me.activeLesson !== 5) return <NotActive code={me.code} badge={BADGE} />;

  return (
    <StudentShell badge={BADGE} code={me.code}>
      {!view.individual?.submittedAt ? (
        <IndividualStep view={view} onChange={setView} />
      ) : view.argument ? (
        <ArgumentStep view={view} onChange={setView} />
      ) : (
        <AfterIndividual view={view} />
      )}
    </StudentShell>
  );
}

/* STEP 1 나의 두 번째 생각 (개인, 1차시와 같은 질문) */
function IndividualStep({ view, onChange }: { view: L5View; onChange: (v: L5View) => void }) {
  const [text, setText] = useState(view.individual?.text ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const autosave = useAutosave(async (v) => {
    await api("/api/l5", { action: "saveIndividual", text: v });
  });
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  async function submit() {
    const ok = await confirm({
      title: "지금 제출할까요?",
      body: <p>제출하면 더 이상 고칠 수 없습니다. 다 썼는지 한 번 더 읽어 보세요.</p>,
      confirmLabel: "제출하기",
      cancelLabel: "더 고쳐 쓸게요",
    });
    if (!ok) return;
    autosave.cancel();
    setBusy(true);
    setError("");
    try {
      onChange(await api<L5View>("/api/l5", { action: "submitIndividual", text }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="s-kicker">STEP 1 나의 두 번째 생각</p>
      <h1 className="s-title">{MODERN_WAR_QUESTION}</h1>
      <p className="s-lead" id="l5-prompt">
        {MODERN_WAR_PROMPT}
      </p>
      {view.individualClosed ? (
        <p className="s-error" role="alert">개인 응답 제출이 마감되었습니다. 선생님께 말씀해 주세요.</p>
      ) : (
        <>
          <textarea
            className="s-textarea"
            rows={9}
            aria-label={MODERN_WAR_QUESTION}
            aria-describedby="l5-prompt"
            placeholder={MODERN_WAR_PLACEHOLDER}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              autosave.schedule(e.target.value);
            }}
          />
          <div className="s-between" style={{ margin: "6px 2px 0" }}>
            <SaveState status={autosave.status} onRetry={autosave.retry} />
            <span className="s-muted">{text.length}자</span>
          </div>
        </>
      )}
      <div className="s-section">
        <h2 className="s-icon-head"><Icon name="lock" /> 1차시 응답은 아직 공개되지 않습니다</h2>
        <p className="s-muted" style={{ marginTop: 0 }}>
          먼저 자신의 생각을 혼자서 작성해 주세요. 친구와 상의하지 않고 지금 생각을 그대로 쓰면 됩니다.
        </p>
      </div>
      <button className="btn-primary" onClick={submit} disabled={busy || view.individualClosed || text.trim().length < 10}>
        {busy ? "제출하는 중…" : "나의 두 번째 생각 제출하기"}
      </button>
      {!view.individualClosed && text.trim().length < 10 && (
        <p className="s-hint" style={{ margin: "8px 2px 0" }}>
          10자 이상 쓰면 제출할 수 있어요. ({text.trim().length}/10)
        </p>
      )}
      {error && <p className="s-error" role="alert">{error}</p>}
    </>
  );
}

/* 개인 응답 제출 후, 사례 논설문 단계가 열리기 전 */
function AfterIndividual({ view }: { view: L5View }) {
  return (
    <>
      <p className="s-kicker">STEP 1 제출 완료</p>
      <h1 className="s-title">두 번째 생각을 제출했습니다.</h1>
      <p className="s-lead" role="status">
        <span className="s-pulse" aria-hidden />
        {fmtTime(view.individual?.submittedAt)}에 제출했습니다. 선생님이 다음 활동을 열면 자동으로 이어집니다. 이 화면을 그대로 두세요.
      </p>
      {view.pre ? (
        <div className="s-two">
          <div className="s-box">
            <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>1차시 나의 첫 번째 생각</h2>
            <p className="s-pre">{view.pre.text}</p>
          </div>
          <div className="s-box">
            <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>5차시 나의 두 번째 생각</h2>
            <p className="s-pre">{view.individual?.text}</p>
          </div>
        </div>
      ) : (
        <div className="s-box">
          <p className="s-pre">{view.individual?.text}</p>
        </div>
      )}
    </>
  );
}

/* STEP 2 사례 논설문 (개인) */
function ArgumentStep({ view, onChange }: { view: L5View; onChange: (v: L5View) => void }) {
  const arg = view.argument!;
  const submitted = !!arg.submittedAt;
  const [values, setValues] = useState<Record<ArgumentFieldKey, string>>(() => fieldValues(arg));
  const valuesRef = useRef(values);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  // 네 칸을 한 번에 저장한다. 저장 시점의 최신 내용을 보낸다.
  const autosave = useAutosave(async () => {
    await api("/api/l5", { action: "saveArgument", fields: valuesRef.current });
  }, 700);
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  function edit(key: ArgumentFieldKey, value: string) {
    const next = { ...valuesRef.current, [key]: value };
    valuesRef.current = next;
    setValues(next);
    autosave.schedule("", "argument");
  }

  async function submit() {
    const ok = await confirm({
      title: "논설문을 제출할까요?",
      body: <p>제출하면 더 이상 고칠 수 없습니다. 다른 견해와 근거를 활용한 반론까지 적었는지 확인해 보세요.</p>,
      confirmLabel: "제출하기",
      cancelLabel: "더 고쳐 쓸게요",
    });
    if (!ok) return;
    autosave.cancel();
    setBusy(true);
    setError("");
    try {
      onChange(await api<L5View>("/api/l5", { action: "submitArgument", fields: valuesRef.current }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ready = values.argument.trim() && values.claim.trim();

  return (
    <>
      <p className="s-kicker">STEP 2 사례 논설문</p>
      <h1 className="s-title">{MODERN_WAR_QUESTION}</h1>
      <p className="s-lead">
        자료를 읽고, 3, 4차시에 만난 관점을 떠올리며 나의 논설문을 혼자 씁니다. 현대 전쟁의 원인을 설명하고, 그렇게 생각하는 이유를 구체적으로 작성해 보세요. 이때, 한 가지 관점으로만 설명할 필요는 없습니다.
      </p>

      <div className="s-box s-guide">
        <h2 style={{ margin: "0 0 6px", fontSize: 16 }}>논설문 작성 안내</h2>
        <p style={{ margin: "0 0 6px" }}>논설문은 서론, 본론, 결론의 구조를 밝혀서 작성하세요.</p>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          {ESSAY_GUIDE.map((g) => (
            <li key={g.part}>
              <strong>{g.part}</strong>: {g.text}
            </li>
          ))}
        </ul>
      </div>

      <div className="s-box">
        <h2 className="s-icon-head" style={{ margin: "0 0 8px", fontSize: 16 }}><Icon name="file" /> {view.caseMaterial?.title || "사례 자료"}</h2>
        {view.caseMaterial?.body.trim() ? (
          <p className="s-pre">{view.caseMaterial.body}</p>
        ) : (
          <p className="s-muted" style={{ margin: 0 }}>
            선생님이 나눠 준 자료를 읽어 주세요.
          </p>
        )}
      </div>

      {ARGUMENT_FIELDS.map((f) => (
        <div key={f.key} className="s-section">
          <h2 style={{ margin: 0 }} id={`af-${f.key}`}>
            {f.label}
          </h2>
          <p className="s-muted" style={{ margin: "2px 0 8px" }} id={`af-${f.key}-hint`}>
            {f.hint}
          </p>
          <textarea
            className="s-textarea"
            aria-labelledby={`af-${f.key}`}
            aria-describedby={`af-${f.key}-hint`}
            rows={f.rows}
            style={f.rows < 4 ? { minHeight: 70 } : undefined}
            value={values[f.key]}
            disabled={submitted}
            onBlur={() => void autosave.flush()}
            onChange={(e) => edit(f.key, e.target.value)}
          />
        </div>
      ))}

      <div className="s-section">
        <p style={{ minHeight: 22, margin: "0 0 8px" }}>
          <SaveState status={autosave.status} onRetry={autosave.retry} />
        </p>
        {submitted ? (
          <p className="s-ok" role="status">
            {fmtTime(arg.submittedAt)}에 논설문을 제출했습니다.
          </p>
        ) : (
          <>
            <button className="btn-primary" onClick={submit} disabled={busy || !ready}>
              {busy ? "제출하는 중…" : "논설문 제출하기"}
            </button>
            {!ready && (
              <p className="s-hint" style={{ margin: "8px 2px 0" }}>
                논설문과 핵심 주장을 쓰면 제출할 수 있어요.
              </p>
            )}
          </>
        )}
        {error && <p className="s-error" role="alert">{error}</p>}
      </div>
    </>
  );
}

function fieldValues(a: L5Argument): Record<ArgumentFieldKey, string> {
  return {
    argument: a.fields.argument ?? "",
    claim: a.fields.claim ?? "",
    counter: a.fields.counter ?? "",
    response: a.fields.response ?? "",
  };
}
