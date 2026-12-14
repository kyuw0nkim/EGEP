export type Emit = (text: string) => void;

// 기존 JSON 클라이언트도 지원한다. 저장이 끝난 후에만 최종 화면을 보낸다.
export function replyStream(req: Request, run: (emit: Emit) => Promise<Response>) {
  if (!req.headers.get("accept")?.includes("application/x-ndjson")) return run(() => {});
  let cancelled = false;
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      function send(value: unknown) {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      }
      try {
        const response = await run((delta) => send({ delta }));
        const data = await response.json();
        send(response.ok ? { done: data } : { error: data.error });
      } catch {
        send({ error: "답변을 저장하지 못했습니다. 대화 기록을 확인하고 다시 시도해 주세요." });
      } finally {
        if (!cancelled) controller.close();
      }
    },
    cancel() {
      cancelled = true;
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
