"use client";

import { useState } from "react";
import { Stat } from "@/components/Stat";
import { useReopen, useTeacher } from "@/components/TeacherContext";
import { fmtTime } from "@/lib/client";
import { getCard } from "@/lib/cards";
import { EXPERTS, L3_STEPS, WW2_QUESTION, shortId } from "@/lib/constants";
import { l3Asked, l3Participants } from "@/lib/logic";
import { EXPERT_IDS, type ChatMessage, type L3Pair } from "@/lib/types";

/** 실제 3차시 기록만 본다(시연 기록, 교사 입력만 있는 조는 시작 전으로 본다). */
function real(l3: L3Pair | undefined): L3Pair | null {
  return l3 && !l3.demo && (l3.messages || l3.firstThoughts) ? l3 : null;
}

const answers = (l3: L3Pair | null) => (l3?.messages ?? []).filter((m) => m.role === "expert" && !m.greeting);
const noEvidence = (m: ChatMessage) => m.role === "expert" && !m.greeting && !m.refused && !(m.cards ?? []).length;

/** T3 3차시 전문가 대화 모니터링 */
export default function TeacherL3() {
  const { state } = useTeacher();
  const reopen = useReopen();
  const [detail, setDetail] = useState<string | null>(null);
  const max = state.settings.l3MaxTurns;

  const rows = state.pairs.map((p) => {
    const l3 = real(state.l3[p.id]);
    const members = state.students.filter((s) => s.pair === p.id).map((s) => s.code);
    const ans = answers(l3);
    return {
      pairId: p.id,
      members,
      l3,
      firsts: l3 ? l3Participants(l3, members).length : 0,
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
  const detailRow = rows.find((r) => r.pairId === detail);

  return (
    <>
      <p className="t-kicker">LESSON 03 TEACHER VIEW</p>
      <h1 className="t-title">3차시 전문가 대화</h1>
      <p className="t-lead">2인 조가 정치, 경제, 사회문화 세 연구자와 나눈 대화, 인용된 근거 카드, 학생이 열어 본 카드, 첫 생각과 한 줄 정리를 봅니다. 5초마다 새로 고칩니다.</p>

      <div className="t-stats">
        <Stat label="시작한 조" value={`${started}/${state.pairs.length}`} sub={`제출 ${submitted}조`} />
        <Stat label="학생 질문" value={totalQ} sub={`전문가별 최대 ${max}회`} />
        <Stat label="근거 없는 답" value={totalNoEv} sub="카드 번호가 없는 답" />
        <Stat label="카드 열람" value={totalOpens} sub="학생이 카드를 펼친 횟수" />
      </div>

      <div className="t-card t-question">
        <div className="icon" aria-hidden>?</div>
        <div>
          <div className="k">탐구 질문</div>
          <div className="q">{WW2_QUESTION}</div>
          <div className="d">첫 생각은 학생이 각자 쓰고, 전문가 대화는 짝과 함께 하며, 한 줄 정리는 다시 각자 씁니다. 세 전문가를 모두 만나야 제출할 수 있습니다.</div>
        </div>
      </div>

      <div className="t-table-wrap t-section">
        <table className="t-table">
          <thead>
            <tr>
              <th>조</th>
              <th>구성원</th>
              <th>단계</th>
              <th>첫 생각</th>
              {EXPERT_IDS.map((e) => (
                <th key={e}>
                  {EXPERTS[e].label} 질문
                </th>
              ))}
              <th>근거 없음</th>
              <th>카드 열람</th>
              <th>상태</th>
              <th>
                <span className="sr-only">자세히</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.pairId}>
                <td style={{ whiteSpace: "nowrap" }}>{shortId(r.pairId)}조</td>
                <td>{r.members.join(", ")}</td>
                <td>{r.l3 ? `${L3_STEPS[(r.l3.step ?? 1) - 1]}${r.l3.expert && (r.l3.step === 3 || r.l3.step === 4) ? ` (${EXPERTS[r.l3.expert].label})` : ""}` : "—"}</td>
                <td>
                  {r.firsts}/{r.members.length}
                </td>
                {EXPERT_IDS.map((e) => {
                  const q = l3Asked(r.l3, e);
                  const sums = r.members.filter((c) => r.l3?.summariesBy?.[c]?.[e]?.text.trim()).length;
                  return (
                    <td key={e}>
                      {q}/{max}
                      {q > 0 && <div style={{ fontSize: 12, color: "var(--t-muted)" }}>정리 {sums}</div>}
                    </td>
                  );
                })}
                <td>{r.noEvidence ? <span className="chip orange">{r.noEvidence}</span> : 0}</td>
                <td>{r.opens}</td>
                <td>
                  {r.l3?.submittedAt ? (
                    <span className="chip green">제출</span>
                  ) : r.l3 ? (
                    <span className="chip orange">진행 중</span>
                  ) : (
                    <span className="chip gray">미시작</span>
                  )}
                </td>
                <td>
                  <button className="t-btn small" disabled={!r.l3} aria-expanded={detail === r.pairId} onClick={() => setDetail(detail === r.pairId ? null : r.pairId)}>
                    {detail === r.pairId ? "닫기" : "보기"}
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
              {shortId(detailRow.pairId)}조 3차시 기록, {detailRow.members.join(", ")}
            </h2>
            <span style={{ display: "flex", gap: 8 }}>
              {detailRow.l3.submittedAt && (
                <button className="t-btn small" onClick={() => void reopen("l3", detailRow.pairId, `${shortId(detailRow.pairId)}조`, "3차시 기록의")}>
                  제출 취소(다시 열기)
                </button>
              )}
              <button className="t-btn small" onClick={() => setDetail(null)}>
                닫기
              </button>
            </span>
          </div>
          <PairDetail l3={detailRow.l3} members={detailRow.members} />
        </div>
      )}
    </>
  );
}

function PairDetail({ l3, members }: { l3: L3Pair; members: string[] }) {
  const views = l3.cardViews ?? [];
  return (
    <div className="t-grid2" style={{ marginTop: 12 }}>
      <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
        <div className="t-compare-box">
          <h3>첫 생각 (각자)</h3>
          {members.map((c) => {
            const f = l3.firstThoughts?.[c];
            return (
              <p key={c} style={{ whiteSpace: "pre-wrap" }}>
                <strong>{c}</strong> {f?.text.trim() || "—"}
                {f?.updatedAt && <span style={{ color: "var(--t-muted)", fontSize: 12 }}> {fmtTime(f.updatedAt)}</span>}
              </p>
            );
          })}
        </div>
        <div className="t-compare-box">
          <h3>한 줄 정리 (각자)</h3>
          {EXPERT_IDS.map((e) => (
            <div key={e} style={{ marginBottom: 8 }}>
              <strong>{EXPERTS[e].label}</strong>
              {members.map((c) => (
                <p key={c} style={{ margin: "2px 0" }}>
                  {c}: {l3.summariesBy?.[c]?.[e]?.text.trim() || "—"}
                </p>
              ))}
            </div>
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
                    <th>기기</th>
                    <th>카드</th>
                    <th>동작</th>
                    <th>펼친 시간</th>
                  </tr>
                </thead>
                <tbody>
                  {views.map((v, i) => (
                    <tr key={i}>
                      <td>{fmtTime(v.at)}</td>
                      <td>{v.viewer}</td>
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
          const msgs = (l3.messages ?? []).filter((m) => m.expert === e);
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
                      {m.role === "student" ? m.author : m.greeting ? "고정 인사" : `${EXPERTS[m.expert].label} 전문가`} {fmtTime(m.at)}
                      {m.role === "expert" && !m.greeting && (m.mock ? " 시연 응답" : m.model ? ` 실제 응답(${m.model})` : "")}
                    </div>
                    {m.text}
                    {m.role === "expert" && !m.greeting && (
                      <div className="cards">
                        {(m.cards ?? []).map((id) => (
                          <span key={id} className="tag" title={getCard(id)?.summary}>
                            {id}
                          </span>
                        ))}
                        {noEvidence(m) && <span className="chip orange">근거 없음</span>}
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
