"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loading, NotActive, StudentShell } from "@/components/StudentShell";
import { MODERN_WAR_PLACEHOLDER, MODERN_WAR_PROMPT, MODERN_WAR_QUESTION } from "@/lib/constants";
import { api, fmtTime, useAutosave, useLeaveWarning } from "@/lib/client";
import { useConfirm } from "@/components/Feedback";
import { SaveState } from "@/components/Status";
import { useMe } from "@/lib/useMe";
import type { Writing } from "@/lib/types";

const BADGE = "1차시 사전 글쓰기";

/** S0 사전 글쓰기: 영상은 교사가 전체 화면으로 보여주고, 학생은 글만 쓴다. 범주(정치, 경제, 사회문화)는 보여주지 않는다. */
export default function Lesson1() {
  const { data: me } = useMe();
  const [writing, setWriting] = useState<Writing | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const autosave = useAutosave(async (v) => {
    await api("/api/l1", { action: "save", text: v });
  });
  useLeaveWarning(autosave.status === "pending" || autosave.status === "error");

  useEffect(() => {
    api<{ writing: Writing | null }>("/api/l1").then((r) => {
      setWriting(r.writing);
      setText(r.writing?.text ?? "");
    });
  }, []);

  if (!me || writing === undefined) return <Loading />;
  if (me.activeLesson !== 1 && !writing?.submittedAt) return <NotActive code={me.code} badge={BADGE} />;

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
      const r = await api<{ writing: Writing }>("/api/l1", { action: "submit", text });
      setWriting(r.writing);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StudentShell badge={BADGE} code={me.code}>
      <p className="s-kicker">나의 첫 번째 생각</p>
      <h1 className="s-title">{MODERN_WAR_QUESTION}</h1>
      <p className="s-lead" id="l1-prompt">
        {MODERN_WAR_PROMPT}
      </p>
      {writing?.submittedAt ? (
        <>
          <div className="s-box">
            <p className="s-pre">{writing.text}</p>
          </div>
          <p className="s-ok" role="status">{fmtTime(writing.submittedAt)}에 제출했습니다. 수고했어요!</p>
          {me.activeLesson === 1 && (
            <Link href="/lesson/2" className="btn-primary" style={{ display: "block", textAlign: "center", textDecoration: "none", marginTop: 12 }}>
              이어서 2차시 배경지식 확인하기 →
            </Link>
          )}
        </>
      ) : (
        <>
          <textarea
            className="s-textarea"
            rows={9}
            aria-label={MODERN_WAR_QUESTION}
            aria-describedby="l1-prompt"
            placeholder={MODERN_WAR_PLACEHOLDER}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              autosave.schedule(e.target.value);
            }}
          />
          <div className="s-between" style={{ margin: "6px 2px 16px" }}>
            <SaveState status={autosave.status} onRetry={autosave.retry} />
            <span className="s-muted">{text.length}자</span>
          </div>
          <button className="btn-primary" onClick={submit} disabled={busy || text.trim().length < 10}>
            {busy ? "제출하는 중…" : "나의 첫 번째 생각 제출하기"}
          </button>
          {text.trim().length < 10 && <p className="s-hint" style={{ margin: "8px 2px 0" }}>10자 이상 쓰면 제출할 수 있어요. ({text.trim().length}/10)</p>}
          {error && <p className="s-error" role="alert">{error}</p>}
        </>
      )}
      <p className="s-foot">정답은 없습니다. 지금 생각하는 그대로 써 주세요.</p>
    </StudentShell>
  );
}
