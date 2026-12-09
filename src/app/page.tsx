"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Icon } from "@/components/Icon";

export default function StudentLogin() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/student", { code });
      router.push("/lesson");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="student-bg">
      <div className="s-card" style={{ maxWidth: 480 }}>
        <div className="s-head">
          <span className="s-brand">
            <span className="s-logo"><Icon name="book" size={18} /></span> History Lab
          </span>
        </div>
        <p className="s-title">역사 탐구실에 오신 것을 환영합니다</p>
        <p className="s-lead">선생님께 받은 학생 코드를 입력하세요.</p>
        <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
          <label className="sr-only" htmlFor="code">
            학생 코드
          </label>
          <input
            id="code"
            className="s-input"
            placeholder="학생 코드 입력 (예: S01)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoFocus
          />
          <button className="btn-primary" disabled={!code.trim() || busy}>
            입장하기 →
          </button>
          {error && <p className="s-error">{error}</p>}
        </form>
        <p className="s-foot">
          <Link href="/teacher">교사용 화면</Link>
        </p>
      </div>
    </div>
  );
}
