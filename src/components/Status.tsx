"use client";

import { saveLabel, useOnline, type SaveStatus } from "@/lib/client";

/** 자동 저장 상태. 스크린리더에도 변화가 전달되고, 실패하면 바로 다시 저장해 볼 수 있다. */
export function SaveState({ status, onRetry, extra }: { status: SaveStatus; onRetry?: () => void; extra?: React.ReactNode }) {
  return (
    <span className={`s-save ${status}`} role="status" aria-live="polite">
      {status === "saved" && <span aria-hidden>✓ </span>}
      {saveLabel(status)}
      {status === "error" && onRetry && (
        <>
          {" "}
          <button type="button" className="link-btn" onClick={onRetry}>
            지금 다시 저장
          </button>
        </>
      )}
      {extra}
    </span>
  );
}

/** 인터넷이 끊겼을 때 위쪽에 띄우는 안내 */
export function OfflineBanner({ teacher }: { teacher?: boolean }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div className={`offline-banner${teacher ? " t" : ""}`} role="alert">
      {teacher
        ? "인터넷 연결이 끊겼습니다. 연결되면 자동으로 다시 불러옵니다."
        : "인터넷 연결이 끊겼습니다. 쓰던 글은 이 화면에 그대로 있고, 연결되면 다시 저장됩니다."}
    </div>
  );
}
