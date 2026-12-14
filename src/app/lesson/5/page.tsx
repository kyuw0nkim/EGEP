"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { ARGUMENT_FIELDS, MODERN_WAR_PLACEHOLDER, MODERN_WAR_PROMPT, MODERN_WAR_QUESTION } from "@/lib/constants";
import { api, fmtTime, saveLabel, useAutosave } from "@/lib/client";
import { useMe } from "@/lib/useMe";
import type { ArgumentFieldKey, L5Argument, Writing } from "@/lib/types";
import { Icon } from "@/components/Icon";

const BADGE = "5차시 · 사후 탐구";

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

  // 두 번째 생각을 제출한 뒤 사례 논증 단계가 열릴 때까지 기다리는 동안 다시 확인한다.
  const waitingForCase = !!view?.individual?.submittedAt && !view.argument;
  useEffect(() => {
    if (!waitingForCase) return;
    const t = setInterval(load, 5000);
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

/* STEP 1 · 나의 두 번째 생각 (개인, 1차시와 같은 질문) */
function IndividualStep({ view, onChange }: { view: L5View; onChange: (v: L5View) => void }) {
  const [text, setText] = useState(view.individual?.text ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const autosave = useAutosave(async (v) => {
    await api("/api/l5", { action: "saveIndividual", text: v });
  });

  async function submit() {
    if (!confirm("제출하면 더 이상 고칠 수 없습니다. 제출할까요?")) return;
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
      <p className="s-kicker">STEP 1 · 나의 두 번째 생각</p>
      <h1 className="s-title">{MODERN_WAR_QUESTION}</h1>
      <p className="s-lead">{MODERN_WAR_PROMPT}</p>
      {view.individualClosed ? (
        <p className="s-error">개인 응답 제출이 마감되었습니다. 선생님께 말씀해 주세요.</p>
      ) : (
        <>
          <textarea
            className="s-textarea"
            rows={9}
            placeholder={MODERN_WAR_PLACEHOLDER}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              autosave.schedule(e.target.value);
            }}
          />
          <div className="s-between" style={{ margin: "6px 2px 0" }}>
            <span className="s-muted">{saveLabel(autosave.status)}</span>
            <span className="s-muted">{text.length}자</span>
          </div>
        </>
      )}
      <div className="s-section">
        <h3 className="s-icon-head"><Icon name="lock" /> 1차시 응답은 아직 공개되지 않습니다</h3>
        <p className="s-muted" style={{ marginTop: 0 }}>
          먼저 자신의 생각을 혼자서 작성해 주세요. 친구와 상의하지 않고 지금 생각을 그대로 쓰면 됩니다.
        </p>
      </div>
      <button className="btn-primary" onClick={submit} disabled={busy || view.individualClosed || text.trim().length < 10}>
        나의 두 번째 생각 제출하기
      </button>
      {error && <p className="s-error">{error}</p>}
    </>
  );
}

/* 개인 응답 제출 후, 사례 논증 단계가 열리기 전 */
function AfterIndividual({ view }: { view: L5View }) {
  return (
    <>
      <p className="s-kicker">STEP 1 · 제출 완료</p>
      <h1 className="s-title">두 번째 생각을 제출했습니다.</h1>
      <p className="s-lead">{fmtTime(view.individual?.submittedAt)}에 제출했습니다. 선생님이 다음 활동을 열면 자동으로 이어집니다.</p>
      {view.pre ? (
        <div className="s-two">
          <div className="s-box">
            <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>1차시 · 나의 첫 번째 생각</h3>
            <p className="s-pre">{view.pre.text}</p>
          </div>
          <div className="s-box">
            <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>5차시 · 나의 두 번째 생각</h3>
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

/* STEP 2 · 사례 논증 (개인) */
function ArgumentStep({ view, onChange }: { view: L5View; onChange: (v: L5View) => void }) {
  const arg = view.argument!;
  const submitted = !!arg.submittedAt;
  const [values, setValues] = useState<Record<ArgumentFieldKey, string>>(() => fieldValues(arg));
  const valuesRef = useRef(values);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const autosave = useAutosave(async () => {
    await api("/api/l5", { action: "saveArgument", fields: valuesRef.current });
  });

  function edit(key: ArgumentFieldKey, value: string) {
    const next = { ...valuesRef.current, [key]: value };
    valuesRef.current = next;
    setValues(next);
    autosave.schedule("");
  }

  async function submit() {
    if (!confirm("논증문을 제출할까요? 제출하면 더 이상 고칠 수 없습니다.")) return;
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

  return (
    <>
      <p className="s-kicker">STEP 2 · 사례 논증</p>
      <h1 className="s-title">이 분쟁은 왜 일어났을까?</h1>
      <p className="s-lead">
        자료를 읽고, 3·4차시에 만난 관점을 떠올리며 나의 논증문을 혼자 씁니다. 한 가지 관점으로만 설명할 필요는 없습니다. 근거가 이끄는 대로 써 주세요.
      </p>

      <div className="s-box">
        <h3 className="s-icon-head" style={{ margin: "0 0 8px", fontSize: 16 }}><Icon name="file" /> {view.caseMaterial?.title || "사례 자료"}</h3>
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
          <h3 style={{ margin: 0 }}>{f.label}</h3>
          <p className="s-muted" style={{ margin: "2px 0 8px" }}>
            {f.hint}
          </p>
          <textarea
            className="s-textarea"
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
        <p className="s-muted" style={{ minHeight: 22 }}>{saveLabel(autosave.status)}</p>
        {submitted ? (
          <p className="s-ok">{fmtTime(arg.submittedAt)}에 논증문을 제출했습니다.</p>
        ) : (
          <button className="btn-primary" onClick={submit} disabled={busy || !values.argument.trim() || !values.claim.trim()}>
            논증문 제출하기
          </button>
        )}
        {error && <p className="s-error">{error}</p>}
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
