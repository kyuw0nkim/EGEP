"use client";

import { useState } from "react";
import { Stat } from "@/components/Stat";
import { useTeacher } from "@/components/TeacherContext";
import { fmtTime } from "@/lib/client";
import { MODERN_WAR_QUESTION, shortId } from "@/lib/constants";
import { teacherUpdate } from "@/lib/teacherApi";

/** T1 1차시 사전 글쓰기 제출 현황 */
export default function TeacherL1() {
  const { state, reload } = useTeacher();
  const [open, setOpen] = useState<string | null>(null);
  const submitted = state.students.filter((s) => state.l1[s.code]?.submittedAt).length;
  const writing = state.students.filter((s) => state.l1[s.code] && !state.l1[s.code].submittedAt).length;

  return (
    <>
      <p className="t-kicker">LESSON 01 · TEACHER VIEW</p>
      <h1 className="t-title">사전 글쓰기 제출 현황</h1>
      <p className="t-lead">5분 영상을 함께 본 뒤, 학생이 개인 기기에서 쓴 첫 번째 생각을 확인합니다. 5초마다 새로 고칩니다.</p>
      <div className="t-stats">
        <Stat label="전체 학생" value={state.students.length} />
        <Stat label="제출" value={`${submitted}/${state.students.length}`} />
        <Stat label="작성 중" value={writing} />
        <Stat label="미입장" value={state.students.length - submitted - writing} />
      </div>
      <div className="t-card t-question">
        <div className="icon">?</div>
        <div>
          <div className="k">1차시 / 5차시 동일 질문</div>
          <div className="q">{MODERN_WAR_QUESTION}</div>
          <div className="d">이 화면에서는 정치·경제·사회문화 범주를 학생에게 보여주지 않습니다.</div>
        </div>
      </div>
      <table className="t-table">
        <thead>
          <tr>
            <th style={{ width: 80 }}>학생</th>
            <th style={{ width: 70 }}>조</th>
            <th style={{ width: 110 }}>상태</th>
            <th>응답</th>
            <th style={{ width: 120 }}>제출 시각</th>
            <th style={{ width: 90 }} />
          </tr>
        </thead>
        <tbody>
          {state.students.map((s) => {
            const w = state.l1[s.code];
            return (
              <tr key={s.code} className="clickable" onClick={() => setOpen(open === s.code ? null : s.code)}>
                <td><strong>{s.code}</strong></td>
                <td>{shortId(s.pair)}조</td>
                <td>
                  {w?.submittedAt ? <span className="chip green">제출</span> : w ? <span className="chip orange">작성 중</span> : <span className="chip gray">미입장</span>}
                </td>
                <td style={{ whiteSpace: open === s.code ? "pre-wrap" : "nowrap", maxWidth: 520, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {w?.text}
                </td>
                <td>{fmtTime(w?.submittedAt)}</td>
                <td>
                  {w?.submittedAt && (
                    <button
                      className="t-btn small"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!confirm(`${s.code} 학생이 응답을 다시 고칠 수 있게 할까요?`)) return;
                        await teacherUpdate({ action: "reopen", kind: "l1", id: s.code });
                        await reload();
                      }}
                    >
                      다시 열기
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
