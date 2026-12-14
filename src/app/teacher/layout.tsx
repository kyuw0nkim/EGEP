"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TeacherCtx, type TeacherState } from "@/components/TeacherContext";
import { api, usePolling } from "@/lib/client";
import { LESSON_TITLES } from "@/lib/constants";
import { setTeacherClass } from "@/lib/teacherApi";
import { Icon } from "@/components/Icon";

const NAV = [
  { href: "/teacher", label: "수업 설정" },
  { href: "/teacher/l1", label: "1차시 · 사전 글쓰기" },
  { href: "/teacher/l2", label: "2차시 · 배경지식 확인" },
  { href: "/teacher/l4", label: "4차시 · 설명문 게시판" },
  { href: "/teacher/l5", label: "5차시 · 관점 변화 분석" },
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
  const { data, error, reload } = usePolling<TeacherState>(`/api/teacher/state?cls=${cls}`, 5000);

  if (error?.status === 401) return <TeacherLogin onDone={reload} />;
  if (!data) return <div className="t-login">불러오는 중…</div>;
  const ready = data.cls === cls;

  const current = NAV.find((n) => n.href === pathname)?.label ?? "";

  async function logout() {
    await api("/api/auth/logout", {});
    router.push("/");
  }

  return (
    <TeacherCtx.Provider value={{ state: data, reload }}>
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
                title={`${c.name} · ${LESSON_TITLES[c.activeLesson]}`}
              >
                {c.id}반
                <small>{c.activeLesson === 0 ? "대기" : c.activeLesson === 1 ? "1·2" : c.activeLesson}</small>
              </button>
            ))}
          </div>
          <h6>수업 운영</h6>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`t-nav${pathname === n.href ? " active" : ""}`}>
              {n.label}
            </Link>
          ))}
          <div className="t-spacer" />
          <button className="t-nav" style={{ background: "none", border: "none", textAlign: "left" }} onClick={logout}>
            로그아웃
          </button>
        </aside>
        <main className="t-main">
          <div className="t-top">
            <span>
              {data.classes.find((c) => c.id === data.cls)?.name} / <strong>{current}</strong>
            </span>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {data.aiMode === "mock" && <span className="chip orange">AI 시연 응답 모드</span>}
              <span className="chip blue">학생 화면: {LESSON_TITLES[data.settings.activeLesson]}</span>
            </span>
          </div>
          <div className="t-content" key={data.cls}>
            {ready ? children : <p className="t-lead">불러오는 중…</p>}
          </div>
        </main>
      </div>
    </TeacherCtx.Provider>
  );
}

function TeacherLogin({ onDone }: { onDone: () => Promise<void> }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/auth/teacher", { passcode });
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <div className="t-login">
      <form className="t-card" onSubmit={submit}>
        <p className="t-kicker">HISTORY LAB</p>
        <h1 className="t-title" style={{ fontSize: 22 }}>
          교사용 대시보드
        </h1>
        <input
          className="t-input"
          type="password"
          placeholder="교사 비밀번호"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          autoFocus
        />
        <button className="t-btn primary">로그인</button>
        {error && <p style={{ color: "var(--t-danger)", margin: 0 }}>{error}</p>}
        <Link href="/" style={{ fontSize: 13, color: "var(--t-muted)" }}>
          학생 화면으로
        </Link>
      </form>
    </div>
  );
}
