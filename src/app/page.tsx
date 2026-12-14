"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useDocumentTitle } from "@/lib/client";
import { Icon } from "@/components/Icon";
import { OfflineBanner } from "@/components/Status";

export default function StudentLogin() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useDocumentTitle("");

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
      <OfflineBanner />
      <div className="s-card" style={{ maxWidth: 480 }}>
        <header className="s-head">
          <span className="s-brand">
            <span className="s-logo">
              <Icon name="book" size={18} />
            </span>{" "}
            History Lab
          </span>
        </header>
        <main>
          <h1 className="s-title">역사 탐구실에 오신 것을 환영합니다</h1>
          <p className="s-lead">학번 네 자리를 입력하세요. 2학년 1반 1번이면 2101입니다.</p>
          <form onSubmit={submit} style={{ display: "grid", gap: 12 }} noValidate>
            <label className="s-field-label" htmlFor="code">
              <span style={{ fontWeight: 600 }}>학번</span>
              <input
                id="code"
                className="s-input"
                placeholder="예: 2101"
                inputMode="numeric"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (error) setError("");
                }}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "code-error" : "code-hint"}
              />
            </label>
            <span id="code-hint" className="s-hint" style={{ marginTop: -6 }}>
              학년, 반, 번호를 이어 쓴 네 자리 숫자예요.
            </span>
            <button className="btn-primary" disabled={!code.trim() || busy}>
              {busy ? "입장하는 중…" : "입장하기 →"}
            </button>
            <p id="code-error" className="s-error" role="alert" hidden={!error} style={{ margin: 0 }}>
              {error}
            </p>
          </form>
          <p className="s-foot">
            <Link href="/teacher">교사용 화면</Link>
          </p>
        </main>
      </div>
    </div>
  );
}
