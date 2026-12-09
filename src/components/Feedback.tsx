"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * 확인 창과 알림(토스트).
 * - 브라우저 기본 confirm()/prompt() 대신 쓴다. 화면 테마에 맞고, 키보드, 스크린리더로 쓸 수 있다.
 * - 확인 창은 <dialog>의 showModal()을 써서 포커스가 창 안에 머물고 Esc로 닫힌다. 닫으면 눌렀던 버튼으로 포커스가 돌아간다.
 */

export interface ConfirmOptions {
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger: 되돌릴 수 없는 일. 취소 버튼에 먼저 포커스가 간다. */
  tone?: "default" | "danger";
  /** 이 글자를 그대로 입력해야 확인 버튼이 켜진다 (전체 초기화 등). */
  requireText?: string;
}

export type ToastTone = "ok" | "error" | "info";

interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
}

interface FeedbackApi {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  toast: (text: string, tone?: ToastTone) => void;
}

const FeedbackCtx = createContext<FeedbackApi | null>(null);

export function useConfirm() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("FeedbackProvider missing");
  return ctx.confirm;
}

export function useToast() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("FeedbackProvider missing");
  return ctx.toast;
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const theme = pathname.startsWith("/teacher") ? "t" : "s";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [req, setReq] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const titleId = useId();
  const bodyId = useId();

  const confirm = useCallback((opts: ConfirmOptions) => {
    // 이미 열려 있으면 이전 요청은 취소로 처리한다.
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      resolver.current = resolve;
      setTyped("");
      setReq(opts);
    });
  }, []);

  const toast = useCallback((text: string, tone: ToastTone = "ok") => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 8000 : 4000);
  }, []);

  useEffect(() => {
    const d = dialogRef.current;
    if (!req || !d) return;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [req]);

  function finish(ok: boolean) {
    const d = dialogRef.current;
    if (d?.open) d.close();
    resolver.current?.(ok);
    resolver.current = null;
    setReq(null);
    opener.current?.focus?.();
  }

  const api = useMemo(() => ({ confirm, toast }), [confirm, toast]);
  const needText = req?.requireText ?? "";
  const canConfirm = !needText || typed.trim() === needText;

  return (
    <FeedbackCtx.Provider value={api}>
      {children}

      <dialog
        ref={dialogRef}
        className={`fb-dialog fb-${theme}`}
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onCancel={(e) => {
          e.preventDefault(); // Esc: 직접 닫아서 포커스 복귀까지 처리한다.
          finish(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) finish(false);
        }}
      >
        {req && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canConfirm) finish(true);
            }}
          >
            <h2 id={titleId} className="fb-title">
              {req.title}
            </h2>
            <div id={bodyId} className="fb-body">
              {req.body}
            </div>
            {needText && (
              <label className="fb-type">
                <span>
                  계속하려면 <strong>{needText}</strong>을(를) 그대로 입력하세요.
                </span>
                <input
                  data-autofocus
                  className={theme === "t" ? "t-input" : "s-input"}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </label>
            )}
            <div className="fb-actions">
              <button
                type="button"
                className={theme === "t" ? "t-btn" : "btn-secondary"}
                data-autofocus={!needText && req.tone === "danger" ? "" : undefined}
                onClick={() => finish(false)}
              >
                {req.cancelLabel ?? "취소"}
              </button>
              <button
                type="submit"
                className={
                  theme === "t"
                    ? `t-btn ${req.tone === "danger" ? "danger-solid" : "primary"}`
                    : `btn-primary fb-confirm${req.tone === "danger" ? " is-danger" : ""}`
                }
                data-autofocus={!needText && req.tone !== "danger" ? "" : undefined}
                disabled={!canConfirm}
              >
                {req.confirmLabel ?? "확인"}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <div className={`fb-toasts fb-${theme}`} aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`fb-toast ${t.tone}`} role={t.tone === "error" ? "alert" : "status"}>
            <span>{t.text}</span>
            <button type="button" aria-label="알림 닫기" onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}>
              ×
            </button>
          </div>
        ))}
      </div>
    </FeedbackCtx.Provider>
  );
}
