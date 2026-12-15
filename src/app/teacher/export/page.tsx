"use client";

import { useTeacher } from "@/components/TeacherContext";

const ITEMS = [
  { kind: "students", label: "학생별 1차시, 5차시 응답과 연구자 검토", rq: "RQ1" },
  { kind: "l2", label: "2차시 배경지식 확인 응답", rq: "" },
  { kind: "l3", label: "3차시 학생별 첫 생각과 전문가별 한 줄 정리", rq: "" },
  { kind: "l3-messages", label: "3차시 전문가 대화 로그 (인용 카드, 사료 인용 없음, 답 거절 표시)", rq: "" },
  { kind: "l3-cards", label: "3차시 근거 카드 열람 기록 (열기, 닫기, 펼친 시간)", rq: "" },
  { kind: "l4", label: "4차시 조별 결과 (인과관계 지도, 관점 순위, 최종 설명문)", rq: "RQ2" },
  { kind: "l4-messages", label: "4차시 전문가 대화 로그 (관점 비교, 초안 검토)", rq: "RQ2" },
  { kind: "l4-drafts", label: "4차시 설명문 버전 기록", rq: "RQ2" },
  { kind: "l5-arguments", label: "5차시 개인 사례 논설문", rq: "RQ3" },
  { kind: "events", label: "활동 이벤트 로그 (입장, 단계 이동, 제출 등)", rq: "" },
];

export default function TeacherExport() {
  const { state } = useTeacher();
  return (
    <>
      <p className="t-kicker">DATA RESEARCH</p>
      <h1 className="t-title">데이터 내보내기</h1>
      <p className="t-lead">엑셀에서 바로 열 수 있는 CSV(UTF-8)로 내려받습니다. 전체 백업은 JSON으로 받으세요.</p>
      <div className="t-table-wrap">
      <table className="t-table">
        <thead>
          <tr>
            <th>자료</th>
            <th style={{ width: 80 }}>연구 질문</th>
            <th style={{ width: 120 }}><span className="sr-only">내려받기</span></th>
          </tr>
        </thead>
        <tbody>
          {ITEMS.map((i) => (
            <tr key={i.kind}>
              <td>{i.label}</td>
              <td>{i.rq && <span className="chip blue">{i.rq}</span>}</td>
              <td>
                <a className="t-btn small" href={`/api/teacher/export?kind=${i.kind}`} style={{ textDecoration: "none" }}>
                  CSV 받기
                </a>
              </td>
            </tr>
          ))}
          <tr>
            <td>전체 백업 (모든 기록과 설정, 이벤트 {state.eventCount}건)</td>
            <td />
            <td>
              <a className="t-btn small primary" href="/api/teacher/export?kind=json" style={{ textDecoration: "none" }}>
                JSON 받기
              </a>
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      <div className="t-note" style={{ marginTop: 16 }}>
        5차시 Think-aloud 녹음, 전사는 이 시스템 밖에서 따로 수집합니다. 대화 로그의 &lsquo;시연 응답&rsquo; 열이 1이면 AI 대신 미리 쓴 시연 문구가 쓰인 기록이니 분석에서 빼 주세요.
      </div>
    </>
  );
}
