"use client";

import { useEffect, useRef, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { api, fmtTime, useAutosave, useLeaveWarning } from "@/lib/client";
import { useConfirm } from "@/components/Feedback";
import { SaveState } from "@/components/Status";
import { useMe } from "@/lib/useMe";
import type { L2Response } from "@/lib/types";

const BADGE = "2차시 배경지식 확인";

interface L2View {
  questions: { id: string; text: string }[];
  response: L2Response | null;
}

/** 2차시: 교과서 수업 뒤 배경, 전개, 결과를 스스로 정리하는 짧은 확인 활동 */
export default function Lesson2() {
  const { data: me } = useMe();
  const [view, setView] = useState<L2View | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef(answers);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const autosave = useAutosave(async () => {
    await api("/api/l2", { action: "save", answers: answersRef.current });
  });
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  useEffect(() => {
    api<L2View>("/api/l2").then((r) => {
      setView(r);
      setAnswers(r.response?.answers ?? {});
      answersRef.current = r.response?.answers ?? {};
    });
  }, []);

  if (!me || !view) return <Loading />;
  const submitted = !!view.response?.submittedAt;
  if (me.activeLesson !== 1 && me.activeLesson !== 2 && !submitted) return <NotActive code={me.code} badge={BADGE} />;

  function change(id: string, value: string) {
    const next = { ...answersRef.current, [id]: value };
    answersRef.current = next;
    setAnswers(next);
    autosave.schedule("");
  }

  async function submit() {
    const ok = await confirm({
      title: "지금 제출할까요?",
      body: <p>제출하면 더 이상 고칠 수 없습니다. 모든 문항을 다시 읽어 보세요.</p>,
      confirmLabel: "제출하기",
      cancelLabel: "더 고쳐 쓸게요",
    });
    if (!ok) return;
    autosave.cancel();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ response: L2Response }>("/api/l2", { action: "submit", answers: answersRef.current });
      setView({ ...view!, response: r.response });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const allAnswered = view.questions.every((q) => answers[q.id]?.trim());

  return (
    <StudentShell badge={BADGE} code={me.code}>
      <p className="s-kicker">오늘 배운 내용 정리</p>
      <h1 className="s-title">제2차 세계대전의 배경, 전개, 결과</h1>
      <p className="s-lead">교과서 수업에서 배운 내용을 자기 말로 정리해 보세요. 점수에 들어가지 않습니다.</p>
      {view.questions.map((q, i) => (
        <div key={q.id} className="s-section">
          <h2 className="s-q" id={`q-${q.id}`}>
            {i + 1}. {q.text}
          </h2>
          {submitted ? (
            <div className="s-box">
              <p className="s-pre">{answers[q.id]}</p>
            </div>
          ) : (
            <textarea
              className="s-textarea"
              rows={4}
              aria-labelledby={`q-${q.id}`}
              value={answers[q.id] ?? ""}
              onChange={(e) => change(q.id, e.target.value)}
            />
          )}
        </div>
      ))}
      <div className="s-section">
        {submitted ? (
          <p className="s-ok" role="status">{fmtTime(view.response?.submittedAt)}에 제출했습니다.</p>
        ) : (
          <>
            <p style={{ minHeight: 22, margin: "0 0 8px" }}>
              <SaveState status={autosave.status} onRetry={autosave.retry} />
            </p>
            <button className="btn-primary" onClick={submit} disabled={busy || !allAnswered}>
              {busy ? "제출하는 중…" : "제출하기"}
            </button>
            {!allAnswered && (
              <p className="s-hint" style={{ margin: "8px 2px 0" }}>
                모든 문항에 답하면 제출할 수 있어요. ({view.questions.filter((q) => answers[q.id]?.trim()).length}/{view.questions.length})
              </p>
            )}
            {error && <p className="s-error" role="alert">{error}</p>}
          </>
        )}
      </div>
    </StudentShell>
  );
}
