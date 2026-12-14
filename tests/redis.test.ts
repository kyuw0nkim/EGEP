import test from "node:test";
import assert from "node:assert/strict";
import { Redis } from "@upstash/redis";
import { createSeed } from "../src/lib/seed";
import { studentSession, getDb, mutate, getEvents, logEvent, getL4, replaceDb, aiCapacity } from "../src/lib/db";

// 테스트 전용 로컬 Redis REST 인스턴스에서만 실행한다.
test(
  "기존 JSON 이관, 동시 저장, 교사 조회 및 초기화",
  { skip: process.env.UPSTASH_REDIS_REST_URL !== "http://127.0.0.1:16390" },
  async () => {
    const r = Redis.fromEnv();
    assert.equal(await r.dbsize(), 0);
    const old = createSeed();
    old.l3["1-01"].firstThought = "전환 전";
    await r.set("historylab:db", old);
    await r.set("historylab:db:ver", "8");
    await r.rpush("historylab:events", { type: "legacy" });
    assert.equal((await getDb()).l3["1-01"].firstThought, "전환 전");
    const sessions = await Promise.all(old.students.slice(0, 26).map((s) => studentSession(s.code)));
    await Promise.all(
      sessions.map(async (session) => {
        assert.ok(session);
        const { student, db } = session;
        assert.deepEqual(Object.keys(db.l3), [student.pair]);
        await session.mutate((d) => {
          getL4(d, student.pair).draft += student.code + " ";
          logEvent(d, student.code, "test");
        });
      }),
    );
    await mutate((d) => {
      d.classSettings["1"].activeLesson = 4;
    });
    const full = await getDb();
    for (const s of old.students.slice(0, 26)) assert.ok(full.l4[s.pair].draft.includes(s.code));
    assert.equal((await getEvents()).length, 27);
    assert.equal((await getEvents())[0].type, "legacy");
    assert.equal(await aiCapacity("test"), 0);
    await aiCapacity("test", 10000);
    assert.ok((await aiCapacity("test")) > 0);
    await replaceDb(createSeed());
    assert.deepEqual((await getDb()).l4, {});
    assert.equal((await getEvents()).length, 0);
  },
);
