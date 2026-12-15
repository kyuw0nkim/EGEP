"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api, useDocumentTitle } from "@/lib/client";
import { Icon } from "@/components/Icon";
import { OfflineBanner } from "@/components/Status";

export function StudentShell({
  badge,
  code,
  children,
}: {
  badge: string;
  code?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  useDocumentTitle(badge);
  async function logout() {
    await api("/api/auth/logout", {});
    router.push("/");
  }
  return (
    <div className="student-bg">
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <OfflineBanner />
      <div className="s-card">
        <header className="s-head">
          <Link href="/lesson" className="s-brand" style={{ textDecoration: "none" }}>
            <span className="s-logo">
              <Icon name="book" size={18} />
            </span>{" "}
            History Lab
          </Link>
          <div className="s-row">
            {code && (
              <button className="btn-ghost" onClick={logout}>
                {code} 나가기<span className="sr-only"> (다른 학번으로 입장)</span>
              </button>
            )}
            <span className="s-badge">{badge}</span>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

/** 해당 차시가 진행 중이 아닐 때 보여주는 안내 */
export function NotActive({ code, badge }: { code?: string; badge: string }) {
  const router = useRouter();
  // 잠깐 안내를 보여 준 뒤, 지금 열린 차시(또는 대기 화면)로 보낸다.
  useEffect(() => {
    const t = setTimeout(() => router.replace("/lesson"), 1500);
    return () => clearTimeout(t);
  }, [router]);
  return (
    <StudentShell badge={badge} code={code}>
      <h1 className="s-title">지금은 이 활동 시간이 아닙니다.</h1>
      <p className="s-lead">지금 열린 활동으로 이동합니다…</p>
      <Link href="/lesson" className="btn-secondary btn-link">
        오늘의 활동으로 가기
      </Link>
    </StudentShell>
  );
}

/** 불러오는 동안 카드 모양을 먼저 보여줘서 화면이 갑자기 튀지 않게 한다. */
export function Loading() {
  return (
    <div className="student-bg">
      <div className="s-card" role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">불러오는 중…</span>
        <div className="skeleton" style={{ width: 150, height: 28, marginBottom: 22 }} aria-hidden />
        <div className="skeleton" style={{ width: "62%", height: 26, marginBottom: 12 }} aria-hidden />
        <div className="skeleton" style={{ width: "90%", height: 16, marginBottom: 8 }} aria-hidden />
        <div className="skeleton" style={{ width: "74%", height: 16, marginBottom: 22 }} aria-hidden />
        <div className="skeleton" style={{ width: "100%", height: 140 }} aria-hidden />
      </div>
    </div>
  );
}
