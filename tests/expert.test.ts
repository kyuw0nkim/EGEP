import { test } from "node:test";
import assert from "node:assert/strict";
import { retrieve } from "../src/lib/retrieve";
import { replyStream } from "../src/lib/stream";
import { api } from "../src/lib/client";

test("질문과 전문가에 맞는 근거를 고르고 명시된 카드를 유지한다", () => {
  for (const [expert, word] of [
    ["politics", "호스바흐"],
    ["economy", "관세"],
    ["society", "백장미단"],
  ] as const) {
    const cards = retrieve(expert, word + "에 대해 설명해 주세요", []);
    assert.equal(cards.length, 12);
    assert.ok(cards.every((c) => c.expert === expert));
    assert.ok(cards.slice(0, 4).some((c) => c.summary.includes(word) || c.sourceShort.includes(word)));
  }
  assert.equal(retrieve("politics", "[정치-100] 다시 설명해 줘", [])[0].id, "정치-100");
});

test("한글이 나뉘어 와도 저장 완료 전에 첫 글자를 표시한다", async (t) => {
  let saved = false;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.mock.method(globalThis, "fetch", async () => {
    const res = await replyStream(new Request("http://localhost", { headers: { accept: "application/x-ndjson" } }), async (emit) => {
      emit("안녕");
      await pending;
      saved = true;
      return Response.json({ ok: true });
    });
    return new Response(
      res.body!.pipeThrough(
        new TransformStream({
          transform(chunk, ctrl) {
            for (const b of chunk) ctrl.enqueue(Uint8Array.of(b));
          },
        }),
      ),
      { headers: res.headers },
    );
  });
  const result = await api("/test", {}, (text) => {
    assert.equal(saved, false);
    assert.equal(text, "안녕");
    release();
  });
  assert.deepEqual(result, { ok: true });
});

test("Gemini 스트림 중단 시 중복 호출 방지, 429 대기 공유", async (t) => {
  for (const key of ["UPSTASH_REDIS_REST_URL", "KV_REST_API_URL", "VERCEL", "AI_RPM_LIMIT"]) delete process.env[key];
  Object.assign(process.env, { AI_MODE: "gemini", GEMINI_API_KEY: "test", GEMINI_MODEL: "gemini-3.8-flash" });
  const { expertL3Reply } = await import("../src/lib/ai");
  let calls = 0;
  let mode = "ok";
  t.mock.method(globalThis, "fetch", async (url: unknown) => {
    calls++;
    assert.match(String(url), /gemini-3.8-flash:streamGenerateContent/);
    if (mode === "429") return Response.json({ error: { message: "quota", code: 429 } }, { status: 429 });
    if (mode === "busy" && calls === 1) return Response.json({ error: { message: "busy", code: 503 } }, { status: 503 });
    const frame = (text: string, end = false) =>
      "data: " +
      JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text }] }, ...(end ? { finishReason: "STOP" } : {}) }] }) +
      "\n\n";
    return new Response(frame("관세") + (mode === "ok" || mode === "busy" ? frame(" [경제-1]", true) : ""), {
      headers: { "content-type": "text/event-stream" },
    });
  });
  const parts: string[] = [];
  const run = () => expertL3Reply({ expert: "economy", firstThoughts: [] }, [], "경제-1 설명", "2101", (s) => parts.push(s));
  mode = "busy";
  assert.equal((await run()).text, "관세 [경제-1]");
  assert.deepEqual(parts, ["관세", " [경제-1]"]);
  assert.equal(calls, 2);
  mode = "interrupted";
  await assert.rejects(run);
  assert.equal(calls, 3);
  mode = "429";
  await assert.rejects(run);
  await assert.rejects(run);
  assert.equal(calls, 4);
});

import { studentAnswer } from "../src/lib/studentAnswer";

test("학생 화면에서 완성 전후의 카드 번호만 숨긴다", () => {
  const answer = "어떤 선택을 했을까요?";
  const raw = answer + " [경제-13] [경제-14, 정치-2]";
  for (let n = answer.length; n <= raw.length; n++) {
    assert.equal(studentAnswer(raw.slice(0, n), true), answer);
  }
  assert.equal(studentAnswer(raw), answer);
  assert.equal(studentAnswer("성명(1930) [경제-13]"), "성명(1930)");
  assert.equal(studentAnswer("왜 그렇게 생각하나요?"), "왜 그렇게 생각하나요?");
});
