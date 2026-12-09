"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { MODERN_WAR_PLACEHOLDER, MODERN_WAR_PROMPT, MODERN_WAR_QUESTION, TEAM_FIELDS } from "@/lib/constants";
import { api, fmtTime, useAutosave, useLeaveWarning } from "@/lib/client";
import { useConfirm } from "@/components/Feedback";
import { SaveState } from "@/components/Status";
import { useMe } from "@/lib/useMe";
import type { L5Team, TeamFieldKey, Writing } from "@/lib/types";
import { Icon } from "@/components/Icon";

const BADGE = "5차시 · 사후 탐구";

interface L5View {
  code: string;
  individual: Writing | null;
  individualClosed: boolean;
  pre: Writing | null;
  teamStageOpen: boolean;
  team: { id: string; name: string; members: string[]; state: L5Team } | null;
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

  // 개인 응답 제출 후 협력 단계가 열릴 때까지 기다리는 동안 다시 확인한다.
  const waitingForTeam = !!view?.individual?.submittedAt && !view.team;
  useEffect(() => {
    if (!waitingForTeam) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [waitingForTeam, load]);

  if (!me || !view) return <Loading />;
  if (me.activeLesson !== 5) return <NotActive code={me.code} badge={BADGE} />;

  return (
    <StudentShell badge={BADGE} code={me.code}>
      {!view.individual?.submittedAt ? (
        <IndividualStep view={view} onChange={setView} />
      ) : view.team ? (
        <TeamStep view={view} onChange={setView} />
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
      <p className="s-kicker">STEP 1 · 나의 두 번째 생각</p>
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

/* 개인 응답 제출 후, 협력 단계가 열리기 전 */
function AfterIndividual({ view }: { view: L5View }) {
  return (
    <>
      <p className="s-kicker">STEP 1 · 제출 완료</p>
      <h1 className="s-title">두 번째 생각을 제출했습니다.</h1>
      <p className="s-lead" role="status">
        <span className="s-pulse" aria-hidden />
        {fmtTime(view.individual?.submittedAt)}에 제출했습니다. 선생님이 다음 활동을 열면 자동으로 이어집니다. 이 화면을 그대로 두세요.
      </p>
      {view.pre ? (
        <div className="s-two">
          <div className="s-box">
            <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>1차시 · 나의 첫 번째 생각</h2>
            <p className="s-pre">{view.pre.text}</p>
          </div>
          <div className="s-box">
            <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>5차시 · 나의 두 번째 생각</h2>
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

/* STEP 2 · 4인 협력 논증 */
function TeamStep({ view, onChange }: { view: L5View; onChange: (v: L5View) => void }) {
  const team = view.team!;
  const submitted = !!team.state.submittedAt;
  const [values, setValues] = useState<Record<TeamFieldKey, string>>(() => fieldValues(team.state));
  const focused = useRef<TeamFieldKey | null>(null);
  const dirty = useRef<Set<TeamFieldKey>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  // 칸마다 가장 최근에 입력한 값. 저장하는 사이 더 입력했다면 '고치는 중' 표시를 지우지 않기 위해 쓴다.
  const latest = useRef<Partial<Record<TeamFieldKey, string>>>({});
  const autosave = useAutosave(async (v, k) => {
    const key = k as TeamFieldKey;
    await api("/api/l5", { action: "saveTeamField", key, text: v });
    if (latest.current[key] === v) dirty.current.delete(key);
  }, 700);
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  // 같은 팀이 여러 기기로 쓰므로, 지금 고치고 있지 않은 칸은 4초마다 팀의 최신 내용으로 바꾼다.
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const v = await api<L5View>("/api/l5");
        if (!v.team) return;
        onChange(v);
        setValues((prev) => {
          const next = { ...prev };
          for (const f of TEAM_FIELDS) {
            if (focused.current === f.key || dirty.current.has(f.key)) continue;
            next[f.key] = v.team!.state.fields[f.key]?.text ?? "";
          }
          return next;
        });
      } catch {
        /* 다음 주기에 다시 시도 */
      }
    }, 4000);
    return () => clearInterval(t);
  }, [onChange]);

  function edit(key: TeamFieldKey, value: string) {
    dirty.current.add(key);
    latest.current[key] = value;
    setValues((v) => ({ ...v, [key]: value }));
    autosave.schedule(value, key);
  }

  async function submit() {
    const ok = await confirm({
      title: "팀 논증문을 제출할까요?",
      body: (
        <>
          <p>제출하면 팀 네 사람 모두 더 이상 고칠 수 없습니다.</p>
          <p>의견이 갈린 부분도 근거와 함께 적혀 있는지 확인해 보세요.</p>
        </>
      ),
      confirmLabel: "제출하기",
      cancelLabel: "더 고쳐 쓸게요",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await autosave.flush();
      onChange(await api<L5View>("/api/l5", { action: "submitTeam" }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="s-kicker">STEP 2 · 4인 협력 논증</p>
      <h1 className="s-title">이 분쟁은 왜 일어났을까?</h1>
      <p className="s-lead">
        {team.name} ({team.members.join(", ")})가 함께 자료를 읽고 논증문을 씁니다. 서로 다른 관점을 반드시 하나로 합칠 필요는 없습니다. 의견이 갈리면 근거와 함께 그대로 적어 주세요.
      </p>

      <div className="s-box">
        <h2 className="s-icon-head" style={{ margin: "0 0 8px", fontSize: 16 }}><Icon name="file" /> {view.caseMaterial?.title || "사례 자료"}</h2>
        {view.caseMaterial?.body.trim() ? (
          <p className="s-pre">{view.caseMaterial.body}</p>
        ) : (
          <p className="s-muted" style={{ margin: 0 }}>
            선생님이 나눠 준 자료를 함께 읽어 주세요.
          </p>
        )}
      </div>

      {TEAM_FIELDS.map((f) => {
        const meta = team.state.fields[f.key];
        return (
          <div key={f.key} className="s-section">
            <div className="s-between">
              <h2 style={{ margin: 0 }} id={`tf-${f.key}`}>
                {f.label}
              </h2>
              {meta && (
                <span className="s-muted">
                  마지막 수정 {meta.by} · {fmtTime(meta.updatedAt)}
                </span>
              )}
            </div>
            <p className="s-muted" style={{ margin: "2px 0 8px" }} id={`tf-${f.key}-hint`}>
              {f.hint}
            </p>
            <textarea
              className="s-textarea"
              aria-labelledby={`tf-${f.key}`}
              aria-describedby={`tf-${f.key}-hint`}
              rows={f.rows}
              style={f.rows < 4 ? { minHeight: 70 } : undefined}
              value={values[f.key]}
              disabled={submitted}
              onFocus={() => (focused.current = f.key)}
              onBlur={() => {
                focused.current = null;
                void autosave.flush();
              }}
              onChange={(e) => edit(f.key, e.target.value)}
            />
          </div>
        );
      })}

      <div className="s-section">
        <p style={{ minHeight: 22, margin: "0 0 8px" }}>
          <SaveState
            status={autosave.status}
            onRetry={autosave.retry}
            extra={<span className="s-muted">{autosave.status !== "idle" ? " · " : ""}한 칸은 한 사람씩 쓰는 것이 좋습니다.</span>}
          />
        </p>
        {submitted ? (
          <p className="s-ok" role="status">
            {fmtTime(team.state.submittedAt)}에 {team.state.submittedBy} 학생이 팀 논증문을 제출했습니다.
          </p>
        ) : (
          <>
            <button className="btn-primary" onClick={submit} disabled={busy || !values.argument.trim() || !values.claim.trim()}>
              {busy ? "제출하는 중…" : "팀 논증문 제출하기"}
            </button>
            {(!values.argument.trim() || !values.claim.trim()) && (
              <p className="s-hint" style={{ margin: "8px 2px 0" }}>
                &lsquo;공동 논증문&rsquo;과 &lsquo;핵심 주장&rsquo;을 쓰면 제출할 수 있어요.
              </p>
            )}
          </>
        )}
        {error && <p className="s-error" role="alert">{error}</p>}
      </div>
    </>
  );
}

function fieldValues(state: L5Team): Record<TeamFieldKey, string> {
  return {
    argument: state.fields.argument?.text ?? "",
    claim: state.fields.claim?.text ?? "",
    counter: state.fields.counter?.text ?? "",
    response: state.fields.response?.text ?? "",
  };
}
