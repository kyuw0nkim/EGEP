"use client";

import { useMemo, useState } from "react";
import { Stat } from "@/components/Stat";
import { useClear, useReopen, useTeacher, useTeacherAction } from "@/components/TeacherContext";
import { fmtTime } from "@/lib/client";
import { EXPERTS, L4_STEPS, WW2_QUESTION, shortId } from "@/lib/constants";
import { factorLabel, perspectiveTags } from "@/lib/logic";

/** T4 역사적 설명문 공유 게시판 */
export default function TeacherL4() {
  const { state } = useTeacher();
  const act = useTeacherAction();
  const reopen = useReopen();
  const clear = useClear();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [compare, setCompare] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);

  const posts = useMemo(
    () =>
      state.pairs.map((p) => {
        const l4 = state.l4[p.id];
        return {
          pairId: p.id,
          members: state.students.filter((s) => s.pair === p.id).map((s) => s.code),
          l4,
          text: l4?.finalText ?? "",
          submitted: !!l4?.submittedAt,
          tags: l4 ? perspectiveTags(l4, state.factors) : [],
        };
      }),
    [state],
  );
  const submittedCount = posts.filter((p) => p.submitted).length;
  const visible = posts.filter(
    (p) => (!filter || p.pairId === filter) && (!query || p.pairId.includes(query) || p.text.includes(query) || (p.l4?.draft ?? "").includes(query)),
  );

  async function togglePublish(v: boolean) {
    await act({ action: "settings", patch: { boardPublished: v } }, v ? "학생에게 게시판을 공개했습니다." : "게시판을 비공개로 바꿨습니다.");
  }

  function toggleCompare(id: string) {
    setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 2 ? [c[1], id] : [...c, id]));
  }

  const detailPost = posts.find((p) => p.pairId === detail);

  return (
    <>
      <p className="t-kicker">LESSON 04 TEACHER VIEW</p>
      <h1 className="t-title">역사적 설명문 공유 게시판</h1>
      <p className="t-lead">2인 1조로 작성한 제2차 세계대전의 원인 설명문을 한곳에 모아 확인합니다. 교사가 공개하면 제출한 조는 다른 조의 글을 볼 수 있습니다.</p>

      <div className="t-stats">
        <Stat label="전체 2인 조" value={state.pairs.length} sub={`${state.students.length}명 공동 탐구`} />
        <Stat label="설명문 제출" value={`${submittedCount}/${state.pairs.length}`} sub="2인 공동 설명문" />
        <Stat label="미제출" value={`${state.pairs.length - submittedCount}조`} sub="작성 여부 확인" />
        <Stat label="학생 공개" value={state.settings.boardPublished ? "공개" : "비공개"} sub="교사가 공개 시점 결정" />
      </div>

      <div className="t-card t-question">
        <div className="icon" aria-hidden>?</div>
        <div>
          <div className="k">공동 탐구 질문</div>
          <div className="q">{WW2_QUESTION}</div>
          <div className="d">한 가지 원인만 나열하지 않고 원인 간 관계와 역사적 근거를 설명하도록 합니다.</div>
        </div>
      </div>

      <div className="t-toolbar">
        <input className="t-input" type="search" aria-label="조 번호 또는 설명 내용 검색" placeholder="조 번호 또는 설명 내용 검색" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: 240 }} />
        <select className="t-select" aria-label="조 선택" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">전체 조</option>
          {state.pairs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id}조
            </option>
          ))}
        </select>
        <button className="t-btn" disabled={compare.length !== 2} onClick={() => setShowCompare(true)}>
          선택한 글 2개 비교
        </button>
        <span style={{ flex: 1 }} />
        <label className="t-switch">
          <input type="checkbox" checked={state.settings.boardPublished} onChange={(e) => togglePublish(e.target.checked)} />
          학생에게 게시판 공개
        </label>
      </div>
      <div className="t-note">학생들은 자기 조 설명문을 제출한 뒤, 교사가 게시판을 공개해야 다른 조의 글을 볼 수 있습니다.</div>

      {showCompare && compare.length === 2 && (
        <div className="t-card" style={{ marginBottom: 16 }}>
          <div className="t-toolbar" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>설명문 비교</h2>
            <button className="t-btn small" onClick={() => setShowCompare(false)}>
              닫기
            </button>
          </div>
          <div className="t-grid2">
            {compare.map((id) => {
              const p = posts.find((x) => x.pairId === id)!;
              return (
                <div key={id} className="t-compare-box">
                  <h3>
                    {shortId(id)}조 {p.tags.map((t) => <span key={t} className="tag">{EXPERTS[t].label}</span>)}
                  </h3>
                  <p>{p.text || p.l4?.draft || "아직 작성하지 않았습니다."}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="t-grid3">
        {visible.map((p) => (
          <div key={p.pairId} className="t-card t-post">
            <div className="t-toolbar" style={{ justifyContent: "space-between", marginBottom: 6 }}>
              <h2>{shortId(p.pairId)}조</h2>
              {p.submitted ? (
                <span className="chip green">제출 완료</span>
              ) : p.l4 ? (
                <span className="chip orange">{L4_STEPS[(p.l4.step || 1) - 1]} 단계</span>
              ) : (
                <span className="chip gray">미시작</span>
              )}
            </div>
            <p>{p.submitted ? p.text : "이 조의 역사적 설명문은 아직 제출되지 않았습니다."}</p>
            <div>
              {p.tags.map((t) => (
                <span key={t} className="tag">
                  {EXPERTS[t].label}
                </span>
              ))}
            </div>
            <div className="foot">
              <button className="t-btn small" aria-expanded={detail === p.pairId} onClick={() => setDetail(detail === p.pairId ? null : p.pairId)}>
                {detail === p.pairId ? "닫기" : "전체 과정 보기"}
              </button>
              <label className="t-switch" style={{ fontSize: 13 }}>
                <input type="checkbox" checked={compare.includes(p.pairId)} onChange={() => toggleCompare(p.pairId)} />
                <span>
                  비교 선택<span className="sr-only"> ({shortId(p.pairId)}조)</span>
                </span>
              </label>
            </div>
          </div>
        ))}
      </div>

      {detailPost && (
        <div className="t-card t-section">
          <div className="t-toolbar" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>
              {shortId(detailPost.pairId)}조 탐구 과정, {detailPost.members.join(", ")}
            </h2>
            <span style={{ display: "flex", gap: 8 }}>
              {detailPost.submitted && (
                <button
                  className="t-btn small"
                  onClick={() => void reopen("l4", detailPost.pairId, `${shortId(detailPost.pairId)}조`, "4차시 설명문의")}
                >
                  제출 취소(다시 열기)
                </button>
              )}
              {detailPost.l4 && (
                <button
                  className="t-btn small danger"
                  onClick={() => void clear("l4", detailPost.pairId, `${shortId(detailPost.pairId)}조`, "4차시 기록")}
                >
                  4차시 기록 초기화
                </button>
              )}
              <button className="t-btn small" onClick={() => setDetail(null)}>
                닫기
              </button>
            </span>
          </div>
          {!detailPost.l4 ? (
            <p>아직 4차시 활동을 시작하지 않았습니다.</p>
          ) : (
            <PairDetail pairId={detailPost.pairId} />
          )}
        </div>
      )}
    </>
  );
}

function PairDetail({ pairId }: { pairId: string }) {
  const { state } = useTeacher();
  const l4 = state.l4[pairId]!;
  const l3 = state.l3[pairId];
  const compareMsgs = l4.messages.filter((m) => m.mode === "l4-compare");
  const reviews = l4.messages.filter((m) => m.mode === "l4-review" && m.role === "expert");
  return (
    <div className="t-grid2" style={{ marginTop: 12 }}>
      <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
        <div className="t-compare-box">
          <h3>3차시 첫 생각{l3?.demo ? " (시연 기록)" : ""}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{l3?.firstThought || "없음"}</p>
        </div>
        <div className="t-compare-box">
          <h3>오늘 더 알아보고 싶은 것</h3>
          <p>{l4.question || "—"}</p>
        </div>
        <div className="t-compare-box">
          <h3>비교하며 알게 된 점</h3>
          <p>{l4.comparisonNote || "—"}</p>
        </div>
        <div className="t-compare-box">
          <h3>인과관계 지도</h3>
          {l4.links.length === 0 ? (
            <p>—</p>
          ) : (
            l4.links.map((l) => (
              <p key={l.id}>
                {factorLabel(state.factors, l.a)} → {factorLabel(state.factors, l.b)}
                {l.reason && <span style={{ color: "var(--t-muted)" }}> {l.reason}</span>}
              </p>
            ))
          )}
        </div>
        <div className="t-compare-box">
          <h3>관점 순위</h3>
          <p>{l4.ranking.length ? l4.ranking.map((e, i) => `${i + 1}위 ${EXPERTS[e].label}`).join(", ") : "—"}</p>
        </div>
        <div className="t-compare-box post">
          <h3>
            {l4.submittedAt ? `최종 설명문 (${fmtTime(l4.submittedAt)} 제출)` : "작성 중 초안"}, 버전 {l4.draftVersions.length}개
          </h3>
          <p>{l4.finalText ?? (l4.draft || "—")}</p>
        </div>
        <div className="t-compare-box">
          <h3>새롭게 고려한 관점</h3>
          <p>{l4.reflection || "—"}</p>
        </div>
      </div>
      <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
        <div className="t-compare-box">
          <h3>초안 검토 (3위 → 2위 관점 전문가)</h3>
          {reviews.length === 0 ? (
            <p>—</p>
          ) : (
            reviews.map((r) => (
              <p key={r.id} style={{ marginBottom: 8 }}>
                <strong>{EXPERTS[r.expert].label}</strong> {fmtTime(r.at)}
                {r.mock ? " 시연 응답" : r.model ? ` 실제 응답(${r.model})` : ""}
                <br />
                {r.text}
              </p>
            ))
          )}
        </div>
        <div className="t-compare-box">
          <h3>관점 비교 대화 ({compareMsgs.filter((m) => m.role === "student").length}턴)</h3>
          <div className="t-chatlog">
            {compareMsgs.length === 0 && <p>—</p>}
            {compareMsgs.map((m) => (
              <div key={m.id} className={`m ${m.role}`}>
                <div className="who">
                  {m.role === "student"
                  ? `${m.author} → ${EXPERTS[m.expert].label}`
                  : `${EXPERTS[m.expert].label} 전문가${m.mock ? " (시연 응답)" : m.model ? ` (실제 응답, ${m.model})` : ""}`}{" "}
                {fmtTime(m.at)}
                </div>
                {m.text}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
