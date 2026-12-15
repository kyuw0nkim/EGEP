"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TeacherCtx, useTeacherAction, type TeacherState } from "@/components/TeacherContext";
import { api, useDocumentTitle, usePolling } from "@/lib/client";
import { LESSON_TITLES } from "@/lib/constants";
import { setTeacherClass } from "@/lib/teacherApi";
import { Icon } from "@/components/Icon";
import { OfflineBanner } from "@/components/Status";

const NAV = [
  { href: "/teacher", label: "수업 설정" },
  { href: "/teacher/l1", label: "1차시 사전 글쓰기" },
  { href: "/teacher/l2", label: "2차시 배경지식 확인" },
  { href: "/teacher/l3", label: "3차시 전문가 대화" },
  { href: "/teacher/l4", label: "4차시 설명문 게시판" },
  { href: "/teacher/l5", label: "5차시 관점 변화 분석" },
  { href: "/teacher/export", label: "데이터 내보내기" },
];

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // 교사가 보고 있는 반. 새로 고쳐도 유지되도록 브라우저에 기억한다.
  const [cls, setCls] = useState("1");
  useEffect(() => {
    const saved = localStorage.getItem("hl_teacher_cls");
    if (saved) setCls(saved);
  }, []);
  useEffect(() => {
    setTeacherClass(cls);
    localStorage.setItem("hl_teacher_cls", cls);
  }, [cls]);
  const { data, error, reload } = usePolling<TeacherState>(`/api/teacher/state?cls=${cls}`, 10000);
  const current = NAV.find((n) => n.href === pathname)?.label ?? "";
  useDocumentTitle(current ? `${current} - 교사` : "교사");

  if (error?.status === 401) return <TeacherLogin onDone={reload} />;
  if (!data)
    return (
      <div className="t-login" role="status" aria-live="polite">
        {error ? <ServerError error={error} /> : "불러오는 중…"}
      </div>
    );
  const ready = data.cls === cls;

  async function logout() {
    await api("/api/auth/logout", {});
    router.push("/");
  }

  return (
    <TeacherCtx.Provider value={{ state: data, reload }}>
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <div className="t-layout">
        <aside className="t-side">
          <div className="t-logo">
            <span className="t-logo-mark">
              <Icon name="book" size={18} />
            </span>
            <span>
              HISTORY LAB
              <small>TEACHER DASHBOARD</small>
            </span>
          </div>
          <h6>반 선택</h6>
          <div className="t-classes" role="radiogroup" aria-label="반 선택">
            {data.classes.map((c) => (
              <button
                key={c.id}
                role="radio"
                aria-checked={cls === c.id}
                className={`t-class${cls === c.id ? " active" : ""}`}
                onClick={() => setCls(c.id)}
                title={`${c.name}, ${LESSON_TITLES[c.activeLesson]}`}
              >
                {c.id}반
                <small>{c.activeLesson === 0 ? "대기" : c.activeLesson === 1 ? "1, 2" : c.activeLesson}</small>
              </button>
            ))}
          </div>
          <nav aria-label="교사 메뉴" className="t-navlist">
            <h6>수업 운영</h6>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="t-nav" aria-current={pathname === n.href ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="t-spacer" />
          <button className="t-nav" onClick={logout}>
            로그아웃
          </button>
        </aside>
        <div className="t-main">
          <OfflineBanner teacher />
          {error && error.status !== 401 && (
            <div className="offline-banner t" role="alert">
              {error.status === 0
                ? "서버와 연결이 불안정합니다. 지금 보이는 내용이 최신이 아닐 수 있어요. 다시 연결을 시도하는 중…"
                : `${error.message} 지금 보이는 내용이 최신이 아닐 수 있어요. 다시 시도하는 중…`}
            </div>
          )}
          <header className="t-top">
            <span>
              {data.classes.find((c) => c.id === data.cls)?.name} / <strong>{current}</strong>
            </span>
            <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <AiChips state={data} />
              <span className="chip blue">학생 화면: {LESSON_TITLES[data.settings.activeLesson]}</span>
              <OpenLessonButton pathname={pathname} state={data} />
            </span>
          </header>
          <main className="t-content" id="main" tabIndex={-1} key={data.cls}>
            {ready ? children : <p className="t-lead">불러오는 중…</p>}
          </main>
        </div>
      </div>
    </TeacherCtx.Provider>
  );
}

/** 처음 불러오기에 실패했을 때: 연결 자체가 안 되는지, 서버가 오류를 냈는지 구분해 원인을 보여 준다. */
function ServerError({ error }: { error: Error & { status?: number; detail?: string } }) {
  if (error.status === 0) return <>서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요. 다시 시도하는 중…</>;
  return (
    <div style={{ display: "grid", gap: 8, maxWidth: 560, textAlign: "left" }}>
      <strong>서버 오류로 교사 화면을 불러오지 못했습니다. 다시 시도하는 중…</strong>
      <span>{error.message}</span>
      {error.detail && error.detail !== error.message && (
        <small style={{ color: "var(--t-muted)", wordBreak: "break-all" }}>
          오류 {error.status}: {error.detail}
        </small>
      )}
    </div>
  );
}

/**
 * 차시 화면(/teacher/l3 등)을 보고 있을 때, 그 차시를 이 반 학생 화면에 바로 여는 버튼.
 * 1, 2차시는 한 시간에 함께 진행하므로 같은 차시로 본다.
 */
function OpenLessonButton({ pathname, state }: { pathname: string | null; state: TeacherState }) {
  const act = useTeacherAction();
  const [busy, setBusy] = useState(false);
  const m = /^\/teacher\/l([1-5])$/.exec(pathname ?? "");
  if (!m) return null;
  const n = Number(m[1]) === 2 ? 1 : Number(m[1]);
  const className = state.classes.find((c) => c.id === state.cls)?.name ?? `${state.cls}반`;
  if (state.settings.activeLesson === n) return <span className="chip green">이 차시가 학생 화면에 열려 있음</span>;
  return (
    <button
      className="t-btn small primary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await act({ action: "settings", patch: { activeLesson: n } }, `${className}에 ${LESSON_TITLES[n]}을(를) 열었습니다. 학생 화면도 곧 바뀝니다.`);
        setBusy(false);
      }}
    >
      {n === 1 ? "1, 2차시" : `${n}차시`}를 {className} 학생 화면에 열기
    </button>
  );
}

/** 지금 시연 응답인지 실제 AI 응답인지, 마지막 AI 호출이 성공했는지 */
function AiChips({ state }: { state: TeacherState }) {
  const { aiInfo: info, aiStatus: last } = state;
  const time = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  // 다른 모드에서 남은 기록(예: 시연 모드로 바꾸기 전 실패)은 보여 주지 않는다.
  const lastHere = last && last.mode === info.mode ? last : null;
  return (
    <>
      {info.mode === "mock" ? (
        <Link href="/teacher#sec-ai" className="chip orange" title={info.reason}>
          시연 응답 모드 (AI 안 씀)
        </Link>
      ) : (
        <Link href="/teacher#sec-ai" className="chip green" title={`${info.reason} 모델: ${info.model}`}>
          실제 AI 응답: {info.provider}
        </Link>
      )}
      {info.problem && (
        <Link href="/teacher#sec-ai" className="chip red">
          AI 설정 문제
        </Link>
      )}
      {lastHere && (
        <Link
          href="/teacher#sec-ai"
          className={`chip ${lastHere.ok ? "gray" : "red"}`}
          title={lastHere.ok ? `${lastHere.model ?? ""} ${lastHere.ms ?? ""}ms` : `${lastHere.message ?? ""} ${lastHere.detail ?? ""}`}
        >
          마지막 AI 응답 {lastHere.ok ? "성공" : "실패"} {time(lastHere.at)}
        </Link>
      )}
    </>
  );
}

function TeacherLogin({ onDone }: { onDone: () => Promise<void> }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/teacher", { passcode });
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="t-login">
      <form className="t-card" onSubmit={submit} noValidate>
        <p className="t-kicker">HISTORY LAB</p>
        <h1 className="t-title" style={{ fontSize: 22 }}>
          교사용 대시보드
        </h1>
        <label className="t-field" style={{ marginBottom: 0 }}>
          <span>교사 비밀번호</span>
          <input
            className="t-input"
            type="password"
            value={passcode}
            onChange={(e) => {
              setPasscode(e.target.value);
              if (error) setError("");
            }}
            autoComplete="current-password"
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "t-login-error" : undefined}
          />
        </label>
        <button className="t-btn primary" disabled={busy || !passcode}>
          {busy ? "확인하는 중…" : "로그인"}
        </button>
        <p id="t-login-error" className="t-msg error" role="alert" hidden={!error} style={{ margin: 0 }}>
          {error}
        </p>
        <Link href="/" style={{ fontSize: 13, color: "var(--t-muted)" }}>
          학생 화면으로
        </Link>
      </form>
    </main>
  );
}
