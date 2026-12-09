"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { Icon } from "@/components/Icon";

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
  async function logout() {
    await api("/api/auth/logout", {});
    router.push("/");
  }
  return (
    <div className="student-bg">
      <div className="s-card">
        <div className="s-head">
          <Link href="/lesson" className="s-brand" style={{ textDecoration: "none" }}>
            <span className="s-logo"><Icon name="book" size={18} /></span> History Lab
          </Link>
          <div className="s-row">
            {code && (
              <button className="btn-ghost" onClick={logout} title="다른 학생 코드로 입장">
                {code} · 나가기
              </button>
            )}
            <span className="s-badge">{badge}</span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** 해당 차시가 진행 중이 아닐 때 보여주는 안내 */
export function NotActive({ code, badge }: { code?: string; badge: string }) {
  return (
    <StudentShell badge={badge} code={code}>
      <p className="s-title">지금은 이 활동 시간이 아닙니다.</p>
      <p className="s-lead">선생님이 활동을 열면 시작할 수 있습니다.</p>
      <Link href="/lesson" className="btn-secondary" style={{ textDecoration: "none", display: "inline-block" }}>
        오늘의 활동으로 가기
      </Link>
    </StudentShell>
  );
}

export function Loading() {
  return (
    <div className="student-bg">
      <div className="s-card">
        <p className="s-muted">불러오는 중…</p>
      </div>
    </div>
  );
}
