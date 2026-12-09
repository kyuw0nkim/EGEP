"use client";

import { Stat } from "@/components/Stat";
import { useTeacher } from "@/components/TeacherContext";
import { fmtTime } from "@/lib/client";
import { teacherUpdate } from "@/lib/teacherApi";

/** 2차시 배경지식 확인 응답 */
export default function TeacherL2() {
  const { state, reload } = useTeacher();
  const submitted = state.students.filter((s) => state.l2[s.code]?.submittedAt).length;
  return (
    <>
      <p className="t-kicker">LESSON 02 · TEACHER VIEW</p>
      <h1 className="t-title">배경지식 확인</h1>
      <p className="t-lead">교과서 수업 뒤 학생이 제2차 세계대전의 배경·전개·결과를 정리한 내용입니다. 문항은 수업 설정에서 바꿀 수 있습니다.</p>
      <div className="t-stats">
        <Stat label="전체 학생" value={state.students.length} />
        <Stat label="제출" value={`${submitted}/${state.students.length}`} />
        <Stat label="문항 수" value={state.l2Questions.length} />
        <Stat label="미제출" value={state.students.length - submitted} />
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="t-table">
          <thead>
            <tr>
              <th style={{ width: 70 }}>학생</th>
              {state.l2Questions.map((q, i) => (
                <th key={q.id} title={q.text} style={{ minWidth: 200 }}>
                  {i + 1}. {q.text.length > 26 ? `${q.text.slice(0, 26)}…` : q.text}
                </th>
              ))}
              <th style={{ width: 110 }}>제출</th>
            </tr>
          </thead>
          <tbody>
            {state.students.map((s) => {
              const r = state.l2[s.code];
              return (
                <tr key={s.code}>
                  <td><strong>{s.code}</strong></td>
                  {state.l2Questions.map((q) => (
                    <td key={q.id} style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>
                      {r?.answers[q.id]}
                    </td>
                  ))}
                  <td>
                    {r?.submittedAt ? (
                      <>
                        <span className="chip green">{fmtTime(r.submittedAt)}</span>
                        <button
                          className="t-btn small"
                          style={{ marginTop: 6 }}
                          onClick={async () => {
                            await teacherUpdate({ action: "reopen", kind: "l2", id: s.code });
                            await reload();
                          }}
                        >
                          다시 열기
                        </button>
                      </>
                    ) : r ? (
                      <span className="chip orange">작성 중</span>
                    ) : (
                      <span className="chip gray">미제출</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
