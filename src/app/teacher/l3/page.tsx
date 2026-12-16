"use client";

import { useState } from "react";
import { Stat } from "@/components/Stat";
import { useClear, useReopen, useTeacher, useTeacherAction } from "@/components/TeacherContext";
import { useConfirm } from "@/components/Feedback";
import { fmtTime } from "@/lib/client";
import { getCard } from "@/lib/cards";
import { EXPERTS, L3_STEPS, WW2_QUESTION, shortId } from "@/lib/constants";
import { l3Asked } from "@/lib/logic";
import { EXPERT_IDS, type ChatMessage, type L3Student } from "@/lib/types";

const answers = (l3: L3Student | null) => (l3?.messages ?? []).filter((m) => m.role === "expert" && !m.greeting);
const noEvidence = (m: ChatMessage) => m.role === "expert" && !m.greeting && !m.refused && !(m.cards ?? []).length;

/** T3 3차시 전문가 대화 모니터링. 3차시는 1인 학습이라 학생 한 명에 한 줄이다. */
export default function TeacherL3() {
  const { state } = useTeacher();
  const reopen = useReopen();
  const clear = useClear();
  const [detail, setDetail] = useState<string | null>(null);
  const max = state.settings.l3MaxTurns;

  const rows = state.students.map((s) => {
    const l3 = state.l3Students?.[s.code] ?? null;
    const ans = answers(l3);
    return {
      code: s.code,
      pair: s.pair,
      l3,
      met: EXPERT_IDS.filter((e) => l3Asked(l3, e) > 0).length,
      questions: (l3?.messages ?? []).filter((m) => m.role === "student").length,
      noEvidence: ans.filter(noEvidence).length,
      refused: ans.filter((m) => m.refused).length,
      opens: (l3?.cardViews ?? []).filter((v) => v.action === "open").length,
    };
  });
  const started = rows.filter((r) => r.l3).length;
  const submitted = rows.filter((r) => r.l3?.submittedAt).length;
  const totalQ = rows.reduce((n, r) => n + r.questions, 0);
  const totalNoEv = rows.reduce((n, r) => n + r.noEvidence, 0);
  const totalOpens = rows.reduce((n, r) => n + r.opens, 0);
  const detailRow = rows.find((r) => r.code === detail);

  return (
    <>
      <p className="t-kicker">LESSON 03 TEACHER VIEW</p>
      <h1 className="t-title">3차시 전문가 대화</h1>
      <p className="t-lead">학생 한 명 한 명이 정치, 경제, 사회문화 세 전문가와 나눈 대화, 인용된 근거 카드, 열어 본 카드, 첫 생각과 한 줄 정리를 봅니다. 5초마다 새로 고칩니다.</p>

      <div className="t-stats">
        <Stat label="시작한 학생" value={`${started}/${state.students.length}`} sub={`제출 ${submitted}명`} />
        <Stat label="학생 질문" value={totalQ} sub={`전문가별 최대 ${max}회`} />
        <Stat label="사료 인용 없는 답" value={totalNoEv} sub="되묻기와 안내 포함" />
        <Stat label="카드 열람" value={totalOpens} sub="학생이 카드를 펼친 횟수" />
      </div>

      <div className="t-card t-question">
        <div className="icon" aria-hidden>?</div>
        <div>
          <div className="k">탐구 질문</div>
          <div className="q">{WW2_QUESTION}</div>
          <div className="d">3차시는 1인 학습입니다. 첫 생각, 전문가 대화, 한 줄 정리를 모두 혼자 하고, 짝의 기록은 보이지 않습니다. 짝의 기록은 4차시에 함께 봅니다. 세 전문가를 모두 만나야 제출할 수 있습니다.</div>
        </div>
      </div>

      <div className="t-table-wrap t-section">
        <table className="t-table">
          <thead>
            <tr>
              <th>학번</th>
              <th>조</th>
              <th>단계</th>
              <th>첫 생각</th>
              {EXPERT_IDS.map((e) => (
                <th key={e}>
                  {EXPERTS[e].label} 질문
                </th>
              ))}
              <th>사료 인용 없음</th>
              <th>카드 열람</th>
              <th>상태</th>
              <th>
                <span className="sr-only">자세히</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code}>
                <td style={{ whiteSpace: "nowrap" }}>{r.code}</td>
                <td style={{ whiteSpace: "nowrap" }}>{shortId(r.pair)}조</td>
                <td>{r.l3 ? `${L3_STEPS[(r.l3.step ?? 1) - 1]}${r.l3.expert && (r.l3.step === 3 || r.l3.step === 4) ? ` (${EXPERTS[r.l3.expert].label})` : ""}` : "—"}</td>
                <td>{r.l3?.firstThought?.text.trim() ? "씀" : "—"}</td>
                {EXPERT_IDS.map((e) => {
                  const q = l3Asked(r.l3, e);
                  const sum = !!r.l3?.summaries?.[e]?.text.trim();
                  return (
                    <td key={e}>
                      {q}/{max}
                      {q > 0 && <div style={{ fontSize: 12, color: "var(--t-muted)" }}>{sum ? "정리함" : "정리 전"}</div>}
                    </td>
                  );
                })}
                <td>{r.noEvidence ? <span className="chip">{r.noEvidence}</span> : 0}</td>
                <td>{r.opens}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {r.l3?.submittedAt ? (
                    <span className="chip green">제출</span>
                  ) : r.l3 ? (
                    <span className="chip orange">진행 중</span>
                  ) : (
                    <span className="chip gray">미시작</span>
                  )}
                  {r.l3 && (
                    <button
                      className="t-btn small danger"
                      style={{ marginLeft: 6 }}
                      onClick={() => void clear("l3", r.code, `${r.code} 학생`, "3차시 기록")}
                    >
                      초기화
                    </button>
                  )}
                </td>
                <td>
                  <button className="t-btn small" disabled={!r.l3} aria-expanded={detail === r.code} onClick={() => setDetail(detail === r.code ? null : r.code)}>
                    {detail === r.code ? "닫기" : "보기"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detailRow?.l3 && (
        <div className="t-card t-section">
          <div className="t-toolbar" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>
              {detailRow.code} 학생 3차시 기록 ({shortId(detailRow.pair)}조)
            </h2>
            <span style={{ display: "flex", gap: 8 }}>
              {detailRow.l3.submittedAt && (
                <button className="t-btn small" onClick={() => void reopen("l3", detailRow.code, `${detailRow.code} 학생`, "3차시 기록의")}>
                  제출 취소(다시 열기)
                </button>
              )}
              <button className="t-btn small danger" onClick={() => void clear("l3", detailRow.code, `${detailRow.code} 학생`, "3차시 기록")}>
                3차시 기록 초기화
              </button>
              <button className="t-btn small" onClick={() => setDetail(null)}>
                닫기
              </button>
            </span>
          </div>
          <p className="t-help" style={{ margin: "8px 0 0" }}>
            대화에서 학생 질문 옆의 &quot;이 턴 삭제&quot;를 누르면 그 질문과 전문가 답이 지워지고, 학생은 그 질문 횟수만큼 다시 물어볼 수 있습니다. 제출한 학생이면 제출도 함께 취소됩니다. 모든 질문을 지우면 첫 생각도 다시 고칠 수 있습니다.
          </p>
          <StudentDetail code={detailRow.code} l3={detailRow.l3} />
        </div>
      )}
    </>
  );
}

function StudentDetail({ code, l3 }: { code: string; l3: L3Student }) {
  const views = l3.cardViews;
  const confirm = useConfirm();
  const act = useTeacherAction();
  async function deleteTurn(m: ChatMessage) {
    const ok = await confirm({
      title: `${code} 학생의 이 질문과 답을 지울까요?`,
      body: (
        <>
          <p style={{ whiteSpace: "pre-wrap" }}>질문: {m.text}</p>
          <p>{EXPERTS[m.expert].label} 전문가의 답도 함께 지워집니다. 학생은 화면을 새로 고친 뒤 다시 질문할 수 있습니다. 되돌릴 수 없습니다.</p>
        </>
      ),
      tone: "danger",
      confirmLabel: "이 턴 삭제",
    });
    if (ok) await act({ action: "l3DeleteTurn", code, messageId: m.id }, "질문과 답을 지웠습니다.");
  }
  return (
    <div className="t-grid2" style={{ marginTop: 12 }}>
      <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
        <div className="t-compare-box">
          <h3>첫 생각</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>
            {l3.firstThought?.text.trim() || "—"}
            {l3.firstThought?.updatedAt && <span style={{ color: "var(--t-muted)", fontSize: 12 }}> {fmtTime(l3.firstThought.updatedAt)}</span>}
          </p>
        </div>
        <div className="t-compare-box">
          <h3>한 줄 정리</h3>
          {EXPERT_IDS.map((e) => (
            <p key={e} style={{ margin: "2px 0 8px" }}>
              <strong>{EXPERTS[e].label}</strong> {l3.summaries[e]?.text.trim() || "—"}
            </p>
          ))}
          {l3.submittedAt && <p style={{ color: "var(--t-muted)" }}>{fmtTime(l3.submittedAt)} 제출</p>}
        </div>
        <div className="t-compare-box">
          <h3>근거 카드 열람 기록 ({views.filter((v) => v.action === "open").length}회)</h3>
          {views.length === 0 ? (
            <p>—</p>
          ) : (
            <div className="t-table-wrap" style={{ maxHeight: 320, overflow: "auto" }}>
              <table className="t-table" style={{ fontSize: 13, whiteSpace: "nowrap" }}>
                <thead>
                  <tr>
                    <th>시각</th>
                    <th>카드</th>
                    <th>동작</th>
                    <th>펼친 시간</th>
                  </tr>
                </thead>
                <tbody>
                  {views.map((v, i) => (
                    <tr key={i}>
                      <td>{fmtTime(v.at)}</td>
                      <td title={getCard(v.cardId)?.summary}>{v.cardId}</td>
                      <td>{v.action === "open" ? "열기" : "닫기"}</td>
                      <td>{v.ms !== undefined ? `${Math.round(v.ms / 100) / 10}초` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
        {EXPERT_IDS.map((e) => {
          const msgs = l3.messages.filter((m) => m.expert === e);
          return (
            <div key={e} className="t-compare-box">
              <h3>
                {EXPERTS[e].name} {EXPERTS[e].title} ({l3Asked(l3, e)}턴)
              </h3>
              <div className="t-chatlog" style={{ maxHeight: 520 }}>
                {msgs.length === 0 && <p>—</p>}
                {msgs.map((m) => (
                  <div key={m.id} className={`m ${m.role}`}>
                    <div className="who">
                      {m.role === "student" ? "학생" : m.greeting ? "고정 인사" : `${EXPERTS[m.expert].label} 전문가`} {fmtTime(m.at)}
                      {m.role === "expert" && !m.greeting && (m.mock ? " 시연 응답" : m.model ? ` 실제 응답(${m.model})` : "")}
                      {m.role === "student" && (
                        <button className="t-btn small danger" style={{ marginLeft: 6, padding: "0 6px" }} onClick={() => void deleteTurn(m)}>
                          이 턴 삭제
                        </button>
                      )}
                    </div>
                    {m.text}
                    {m.role === "expert" && !m.greeting && (
                      <div className="cards">
                        {(m.cards ?? []).map((id) => (
                          <span key={id} className="tag" title={getCard(id)?.summary}>
                            {id}
                          </span>
                        ))}
                        {noEvidence(m) && <span className="chip">사료 인용 없음</span>}
                        {m.refused && <span className="chip gray">답 거절</span>}
                        {(m.unknownCards ?? []).length > 0 && <span className="chip orange">확인 안 된 번호: {m.unknownCards!.join(", ")}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
