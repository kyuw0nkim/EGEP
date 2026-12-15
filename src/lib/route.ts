import { NextResponse } from "next/server";

/**
 * 처리하지 못한 서버 오류를 화면에 보여 줄 수 있는 JSON으로 바꾼다.
 * 이것이 없으면 Next.js가 본문 없는 500을 돌려줘서, 교사 화면에는 원인 없이
 * "서버에 연결할 수 없습니다"만 보이고 진짜 이유(저장소 미설정 등)는 서버 로그에만 남는다.
 */
export function describeServerError(e: unknown): { error: string; detail: string; status: number } {
  const detail = errorText(e).slice(0, 300);
  const storage = (error: string) => ({ error, detail, status: 503 });
  if (/저장소가 설정되지 않았습니다/.test(detail)) return storage(detail);
  if (/WRONGPASS|unauthori[sz]ed|invalid (api )?token|NOAUTH/i.test(detail))
    return storage("저장소(Upstash Redis) 인증에 실패했습니다. Vercel 환경변수의 REST 토큰을 확인하고 다시 배포해 주세요.");
  if (/max (daily )?requests? limit|limit exceeded|quota/i.test(detail))
    return storage("저장소(Upstash Redis) 사용량 한도를 넘었습니다. Upstash 콘솔에서 사용량과 요금제를 확인해 주세요.");
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR|bad port/i.test(detail))
    return storage("저장소(Upstash Redis)에 연결할 수 없습니다. 저장소 주소(REST URL) 환경변수와 Upstash 상태를 확인해 주세요.");
  // 앱이 일부러 던진 한국어 안내(예: 저장 충돌)는 그대로 보여 준다.
  if (e instanceof Error && /[가-힣]/.test(e.message)) return { error: e.message, detail, status: 500 };
  return { error: "서버에서 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.", detail, status: 500 };
}

function errorText(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as Error & { cause?: unknown }).cause;
  return cause ? `${e.message} (${errorText(cause)})` : e.message;
}

/** 라우트 처리 함수를 감싸 예외를 JSON 오류 응답으로 돌려준다. */
export function withErrors<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (e) {
      console.error(e);
      const { error, detail, status } = describeServerError(e);
      return NextResponse.json({ error, detail }, { status });
    }
  };
}
