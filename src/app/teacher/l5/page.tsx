"use client";

import { useEffect, useState } from "react";
import { Stat } from "@/components/Stat";
import { useReopen, useTeacher, useTeacherAction } from "@/components/TeacherContext";
import { useConfirm } from "@/components/Feedback";
import { fmtTime } from "@/lib/client";
import { ARGUMENT_FIELDS, LEGACY_ARGUMENT_FIELDS, MODERN_WAR_QUESTION, REVIEW_CHECKS, shortId } from "@/lib/constants";
import type { ClassSettings, ReviewCheck, Settings } from "@/lib/types";
import { Icon } from "@/components/Icon";

/** T5 관점 변화 및 사례 논설문 대시보드 */
export default function TeacherL5() {
  const { state } = useTeacher();
  const act = useTeacherAction();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"individual" | "argument">("individual");
  const s = state.settings;
  const postCount = state.students.filter((st) => state.l5Individual[st.code]?.submittedAt).length;
  const argDone = state.students.filter((st) => state.l5Arguments[st.code]?.submittedAt).length;

  async function setFlag(patch: Partial<Settings & ClassSettings>, okMessage?: string) {
    await act({ action: "settings", patch }, okMessage);
  }

  async function toggleClosed() {
    if (!s.l5IndividualClosed) {
      const ok = await confirm({
        title: "개인 응답을 마감할까요?",
        body: <p>마감하면 아직 제출하지 않은 학생은 더 이상 제출할 수 없습니다. ({postCount}/{state.students.length}명 제출)</p>,
        confirmLabel: "마감하기",
      });
      if (!ok) return;
    }
    await setFlag({ l5IndividualClosed: !s.l5IndividualClosed }, s.l5IndividualClosed ? "개인 응답을 다시 받습니다." : "개인 응답을 마감했습니다.");
  }

  return (
    <>
      <p className="t-kicker">LESSON 05 TEACHER VIEW</p>
      <h1 className="t-title">관점 변화 및 사례 논설문 대시보드</h1>
      <p className="t-lead">
        1차시와 동일한 질문에 대한 <strong>개인별 응답 변화</strong>를 확인한 뒤, 학생이 각자 쓴 현대 전쟁 사례 논설문을 열람합니다.
      </p>

      <div className="t-stats">
        <Stat label="개인 사후 응답" value={`${postCount}/${state.students.length}명`} sub="조별 공동이 아닌 개인 응답" />
        <Stat label="개인 응답 수집" value={s.l5IndividualClosed ? "마감" : "진행 중"} sub="마감 후 비교 분석" />
        <Stat label="사례 논설문" value={`${argDone}/${state.students.length}명`} sub="개인 활동" />
        <Stat label="Think-aloud 기록" value="별도 수집" sub="동의 및 연구윤리 확인" />
      </div>

      <div className="t-card t-question">
        <div className="icon" aria-hidden><Icon name="compare" size={22} /></div>
        <div>
          <div className="k">1차시 / 5차시 동일 질문</div>
          <div className="q">{MODERN_WAR_QUESTION}</div>
          <div className="d">
            1차시: 5분 영상 시청 후 개인 글쓰기, 5차시: 기사 자료를 보기 <strong>이전</strong>에 개인 글쓰기
          </div>
        </div>
      </div>

      <div className="t-card" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>수업 진행 순서</h2>
        <div className="t-toolbar" style={{ marginBottom: 0 }}>
          <button className={`t-btn${s.l5IndividualClosed ? "" : " primary"}`} onClick={toggleClosed}>
            {s.l5IndividualClosed ? "① 개인 응답 다시 받기" : "① 개인 응답 마감"}
          </button>
          <button className={`t-btn${s.l5CaseOpen ? "" : " primary"}`} onClick={() => setFlag({ l5CaseOpen: !s.l5CaseOpen }, s.l5CaseOpen ? "사례 논설문 단계를 닫았습니다." : "사례 논설문 단계를 열었습니다.")}>
            {s.l5CaseOpen ? "② 사례 논설문 단계 닫기" : "② 사례 논설문 단계 열기"}
          </button>
          <label className="t-switch">
            <input type="checkbox" checked={s.l5ShowPreAfterSubmit} onChange={(e) => setFlag({ l5ShowPreAfterSubmit: e.target.checked })} />
            제출한 학생에게 자기 1차시 응답 보여주기 (모든 반 공통)
          </label>
        </div>
        <p className="t-help" style={{ margin: "10px 0 0" }}>
          학생은 개인 응답을 제출해야 논설문과 기사 쓰기 화면을 볼 수 있습니다. 사례 논설문 단계는 개인 응답이 모두 모인 뒤 여는 것을 권합니다.
        </p>
      </div>

      <div className="t-pills" role="group" aria-label="보기 전환">
        <button className={tab === "individual" ? "active" : ""} aria-pressed={tab === "individual"} onClick={() => setTab("individual")}>
          ① 개인별 사전, 사후 응답
        </button>
        <button className={tab === "argument" ? "active" : ""} aria-pressed={tab === "argument"} onClick={() => setTab("argument")}>
          ② 개인 사례 논설문
        </button>
      </div>

      {tab === "individual" ? <IndividualTab /> : <ArgumentTab />}
    </>
  );
}

function IndividualTab() {
  const { state } = useTeacher();
  const [selected, setSelected] = useState(state.students[0]?.code ?? "");
  const chip = (submitted?: string, exists?: boolean) =>
    submitted ? <span className="chip green">제출</span> : exists ? <span className="chip orange">작성 중</span> : <span className="chip gray">미제출</span>;

  return (
    <>
      <div className="t-toolbar">
        <span className="t-switch">
          사후 응답 수합 <span className={`chip ${state.settings.l5IndividualClosed ? "green" : "orange"}`}>{state.settings.l5IndividualClosed ? "응답 마감" : "진행 중"}</span>
        </span>
        <span style={{ flex: 1 }} />
        <a className="t-btn" href="/api/teacher/export?kind=students" style={{ textDecoration: "none" }}>
          CSV 내려받기
        </a>
      </div>
      <div className="t-note t-icon-line"><Icon name="lock" size={16} /> 교사 전용: 개인 사전, 사후 응답을 비교할 수 있습니다. 변화 해석은 연구자의 질적 검토가 필요합니다.</div>
      <div className="t-grid2">
        <div className="t-card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="t-toolbar" style={{ justifyContent: "space-between", padding: "14px 16px 0" }}>
            <strong>학생별 제출 현황</strong>
            <span style={{ fontSize: 12, color: "var(--t-muted)" }}>학번, 2인 조와 연결</span>
          </div>
          <div className="t-table-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="t-table">
            <thead>
              <tr>
                <th>학생</th>
                <th>소속 조</th>
                <th>1차시</th>
                <th>5차시</th>
              </tr>
            </thead>
            <tbody>
              {state.students.map((st) => (
                <tr key={st.code} className={`clickable${selected === st.code ? " selected" : ""}`} onClick={() => setSelected(st.code)}>
                  <td>
                    <button
                      type="button"
                      className="t-row-btn"
                      style={{ color: "var(--t-brand-ink)" }}
                      aria-pressed={selected === st.code}
                      aria-label={`${st.code} 응답 비교 보기`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(st.code);
                      }}
                    >
                      {st.code}
                    </button>
                  </td>
                  <td>{shortId(st.pair)}조</td>
                  <td>{chip(state.l1[st.code]?.submittedAt, !!state.l1[st.code])}</td>
                  <td>{chip(state.l5Individual[st.code]?.submittedAt, !!state.l5Individual[st.code])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
        {selected && <ComparePanel key={selected} code={selected} />}
      </div>
    </>
  );
}

function ComparePanel({ code }: { code: string }) {
  const { state } = useTeacher();
  const act = useTeacherAction();
  const reopen = useReopen();
  const student = state.students.find((s) => s.code === code);
  const review = state.reviews[code];
  const [checks, setChecks] = useState<Partial<Record<ReviewCheck, boolean>>>(review?.checks ?? {});
  const [memo, setMemo] = useState(review?.memo ?? "");
  const [saved, setSaved] = useState("");
  useEffect(() => setSaved(""), [checks, memo]);

  async function save() {
    if (await act({ action: "review", code, checks, memo })) setSaved("저장했습니다.");
  }

  const pre = state.l1[code];
  const post = state.l5Individual[code];
  return (
    <div className="t-card" style={{ alignSelf: "start" }}>
      <div className="t-toolbar" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>개인 응답 비교</h2>
        <span style={{ fontSize: 12, color: "var(--t-muted)" }}>
          {code}, {student ? shortId(student.pair) : ""}조
        </span>
      </div>
      <p style={{ fontSize: 13, color: "var(--t-muted)", margin: "0 0 8px" }}>동일 질문: {MODERN_WAR_QUESTION}</p>
      <div className="t-compare-box" style={{ marginBottom: 10 }}>
        <h3>1차시 영상 시청 후 개인 글쓰기 {pre?.submittedAt && <span style={{ color: "var(--t-faint)", fontWeight: 400 }}>{fmtTime(pre.submittedAt)}</span>}</h3>
        <p>{pre?.text || "응답 없음"}</p>
      </div>
      <div className="t-compare-box post" style={{ marginBottom: 14 }}>
        <h3>5차시 개인 사후 글쓰기 {post?.submittedAt && <span style={{ color: "var(--t-faint)", fontWeight: 400 }}>{fmtTime(post.submittedAt)}</span>}</h3>
        <p>{post?.text || "응답 없음"}</p>
      </div>
      <h3 style={{ margin: "0 0 6px", fontSize: 13 }}>
        연구자 검토 항목 <span style={{ fontWeight: 400, color: "var(--t-muted)" }}>(자동 평가 아님)</span>
      </h3>
      <div className="t-checks">
        {REVIEW_CHECKS.map((c) => (
          <label key={c.key}>
            <input type="checkbox" checked={!!checks[c.key]} onChange={(e) => setChecks({ ...checks, [c.key]: e.target.checked })} />
            {c.label}
          </label>
        ))}
      </div>
      <textarea className="t-textarea" aria-label="연구자 메모" style={{ minHeight: 70, marginTop: 10 }} placeholder="연구자 메모" value={memo} onChange={(e) => setMemo(e.target.value)} />
      <div className="t-toolbar" style={{ marginTop: 8 }}>
        <button className="t-btn primary" onClick={save}>
          검토 저장
        </button>
        <span className="t-msg ok" role="status">{saved}</span>
        {post?.submittedAt && (
          <button
            className="t-btn small"
            onClick={() => void reopen("l5i", code, `${code} 학생`, "5차시 개인 응답의")}
          >
            제출 취소
          </button>
        )}
      </div>
      <p style={{ fontSize: 12.5, color: "var(--t-muted)", borderTop: "1px solid var(--t-line-soft)", paddingTop: 10, marginBottom: 0 }}>
        두 글의 차이가 곧바로 멀티 에이전트의 인과적 효과를 입증하는 것은 아닙니다. 2차시 교과서 수업과 반복 측정 등의 영향도 고려해야 합니다.
      </p>
    </div>
  );
}

function ArgumentTab() {
  const { state } = useTeacher();
  const reopen = useReopen();
  const [selected, setSelected] = useState(state.students[0]?.code ?? "");
  const st = state.l5Arguments[selected];

  return (
    <>
      <div className="t-note">
        두 번째 생각을 제출한 학생은 <strong>각자</strong> 논설문과 핵심 주장을 쓰고, 현대 전쟁 가상 기사를 읽은 뒤 기사 마지막 문단을 완성합니다. 3, 4차시에 만난 관점을 어떻게 가져다 쓰는지 개인 단위로 확인할 수 있습니다.
      </div>
      <div className="t-roster-grid" role="group" aria-label="학생 선택">
        {state.students.map((stu) => {
          const a = state.l5Arguments[stu.code];
          const started = a && Object.values(a.fields).some((v) => v?.trim());
          return (
            <button
              key={stu.code}
              className="t-card"
              aria-pressed={selected === stu.code}
              style={{ textAlign: "left", padding: "8px 10px", borderColor: selected === stu.code ? "var(--t-accent-line)" : undefined, background: selected === stu.code ? "var(--t-accent-tint)" : undefined }}
              onClick={() => setSelected(stu.code)}
            >
              <strong>{stu.code}</strong>
              <div style={{ marginTop: 4 }}>
                {a?.submittedAt ? <span className="chip green">제출</span> : started ? <span className="chip orange">작성 중</span> : <span className="chip gray">미시작</span>}
              </div>
            </button>
          );
        })}
      </div>
      {selected && (
        <div className="t-card">
          <div className="t-toolbar" style={{ justifyContent: "space-between" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>{selected} 사례 논설문</h2>
            </div>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {st?.submittedAt ? (
                <>
                  <span className="chip green">제출 완료 {fmtTime(st.submittedAt)}</span>
                  <button className="t-btn small" onClick={() => void reopen("l5a", selected, `${selected} 학생`, "5차시 사례 논설문의")}>
                    다시 열기
                  </button>
                </>
              ) : st ? (
                <span className="chip orange">작성 중 {fmtTime(st.updatedAt)}</span>
              ) : (
                <span className="chip gray">미시작</span>
              )}
            </span>
          </div>
          <div className="t-compare-box" style={{ margin: "10px 0 6px" }}>
            <h3>논설문</h3>
            <p>{st?.fields.argument || "—"}</p>
          </div>
          <table className="t-table">
            <tbody>
              {[...ARGUMENT_FIELDS.filter((f) => f.key !== "argument"), ...LEGACY_ARGUMENT_FIELDS.filter((f) => st?.fields[f.key]?.trim())].map((f) => (
                <tr key={f.key}>
                  <td style={{ width: 160, fontWeight: 600 }}>{f.label}</td>
                  <td style={{ whiteSpace: "pre-wrap" }}>
                    {"lead" in f && typeof f.lead === "string" && st?.fields[f.key]?.trim() ? <strong>{f.lead} </strong> : null}
                    {st?.fields[f.key] || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: 12.5, color: "var(--t-muted)", marginBottom: 0 }}>
            사례 논설문은 1차시, 5차시 같은 질문 응답(①)과 따로 봅니다. 기사 자료를 보고 쓴 글이 함께 있어 직접 비교하지 않습니다.
          </p>
        </div>
      )}
    </>
  );
}
