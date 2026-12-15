import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { createSeed } from "./seed";
import { EXPERT_IDS, type AiStatus, type ClassSettings, type DB, type ExpertId, type L3Pair, type L3Student, type L3Text, type L4Pair, type LogEvent } from "./types";

/**
 * 저장소. 전체 데이터를 JSON 하나로 다룬다.
 *  - Upstash Redis 환경변수가 있으면 Redis에 저장한다 (Vercel 배포용).
 *    서버리스 인스턴스가 여러 개라서 매 요청마다 새로 읽고, 쓸 때는 버전을 비교해
 *    다른 학생의 저장을 덮어쓰지 않도록 충돌 시 다시 시도한다.
 *    활동 이벤트 로그는 크기가 계속 커지므로 별도 리스트에 쌓는다.
 *  - 없으면 data/db.json 파일에 저장한다 (로컬 개발, 교실 서버 한 대 운영용).
 */

const FILE = process.env.DATA_FILE || path.join(process.cwd(), "data", "db.json");

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

const DATA_KEY = "historylab:db";
const VER_KEY = "historylab:db:ver";
const EVENTS_KEY = "historylab:events";

type Holder = typeof globalThis & { __historyLabDb?: DB; __historyLabRedis?: Redis };

/** 저장된 데이터가 지금 형식(반 구성, 학번)인지 본다. 예전 형식은 옮기지 않고 따로 보관한 뒤 새로 시작한다. */
function isCurrent(parsed: DB) {
  return parsed.version === createSeed().version;
}

/** 저장된 데이터에 새로 생긴 필드의 기본값을 채우고, 없어진 4인 팀 기록은 버린다. */
function withDefaults(parsed: DB): DB {
  const seed = createSeed();
  const { teams: _teams, l5Teams: _l5Teams, ...rest } = parsed as DB & { teams?: unknown; l5Teams?: unknown };
  return { ...seed, ...rest, settings: { ...seed.settings, ...rest.settings } };
}

// ───────────────────────── Redis 백엔드 ─────────────────────────

function redis(): Redis | null {
  if (!REDIS_URL || !REDIS_TOKEN) {
    if (process.env.VERCEL) {
      throw new Error(
        "저장소가 설정되지 않았습니다. Vercel 프로젝트의 Storage 탭에서 Upstash Redis를 연결한 뒤 다시 배포해 주세요.",
      );
    }
    return null;
  }
  const g = globalThis as Holder;
  // 값을 직접 JSON 문자열로 다루므로 라이브러리의 자동 변환은 끈다.
  g.__historyLabRedis ??= new Redis({ url: REDIS_URL, token: REDIS_TOKEN, automaticDeserialization: false });
  return g.__historyLabRedis;
}

const SEED_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], '1')
return 1`;

const CAS_SCRIPT = `
local v = redis.call('GET', KEYS[2])
if v ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('SET', KEYS[2], tostring(tonumber(v) + 1))
return 1`;

const REPLACE_SCRIPT = `
redis.call('SET', KEYS[1], ARGV[1])
redis.call('INCR', KEYS[2])
redis.call('DEL', KEYS[3])
return 1`;

const blob = (db: DB) => JSON.stringify({ ...db, events: [] });

async function redisRead(r: Redis): Promise<{ db: DB; ver: string }> {
  for (let i = 0; i < 3; i++) {
    const [raw, ver] = await r.mget<[string | null, string | null]>(DATA_KEY, VER_KEY);
    if (raw && ver) {
      const parsed = JSON.parse(raw) as DB;
      if (isCurrent(parsed)) return { db: withDefaults(parsed), ver: String(ver) };
      // 예전 형식: 원본을 따로 보관하고, 버전을 비교해 한 번만 새 데이터로 바꾼다.
      await r.set(`${DATA_KEY}:v${parsed.version ?? 0}.bak`, raw);
      await r.eval(CAS_SCRIPT, [DATA_KEY, VER_KEY], [String(ver), blob(createSeed())]);
      continue;
    }
    // 처음 쓰는 저장소: 동시에 여러 인스턴스가 와도 한 번만 초기 데이터를 넣는다.
    await r.eval(SEED_SCRIPT, [DATA_KEY, VER_KEY], [blob(createSeed())]);
  }
  throw new Error("저장소를 초기화하지 못했습니다.");
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
const MAX_ATTEMPTS = 10;

async function redisMutate<T>(r: Redis, fn: (db: DB) => T): Promise<T> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { db, ver } = await redisRead(r);
    const result = fn(db); // 충돌 시 다시 실행되므로 fn은 db만 바꿔야 한다.
    const ok = await r.eval(CAS_SCRIPT, [DATA_KEY, VER_KEY], [ver, blob(db)]);
    if (Number(ok) === 1) {
      if (db.events.length) await r.rpush(EVENTS_KEY, ...db.events.map((e) => JSON.stringify(e)));
      return result;
    }
    await sleep(15 + Math.random() * 60 * (attempt + 1));
  }
  throw new Error("동시에 저장하는 사람이 많아 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

// ───────────────────────── 파일 백엔드 ─────────────────────────

function fileWrite(data: DB) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, FILE);
}

function fileLoad(): DB {
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8")) as DB;
    if (!isCurrent(parsed)) {
      fs.copyFileSync(FILE, `${FILE}.v${parsed.version ?? 0}.bak`);
      throw new Error("old format");
    }
    return withDefaults(parsed);
  } catch {
    const seed = createSeed();
    fileWrite(seed);
    return seed;
  }
}

function fileDb(): DB {
  const g = globalThis as Holder;
  return (g.__historyLabDb ??= fileLoad());
}

// ───────────────────────── 공개 함수 ─────────────────────────

/**
 * 현재 데이터를 읽는다. 읽기 전용으로만 쓰고, 바꿀 때는 mutate를 쓴다.
 * Redis 모드에서는 events가 비어 있다 (getEvents 사용).
 */
export async function getDb(): Promise<DB> {
  const r = redis();
  return r ? (await redisRead(r)).db : fileDb();
}

/** 데이터를 바꾸고 바로 저장한다. fn은 (충돌 시) 여러 번 실행될 수 있으니 db만 바꿔야 한다. */
export async function mutate<T>(fn: (db: DB) => T): Promise<T> {
  const r = redis();
  if (r) return redisMutate(r, fn);
  const db = fileDb();
  const result = fn(db);
  fileWrite(db);
  return result;
}

export async function replaceDb(next: DB) {
  const r = redis();
  if (r) {
    await r.eval(REPLACE_SCRIPT, [DATA_KEY, VER_KEY, EVENTS_KEY], [blob(next)]);
    return;
  }
  (globalThis as Holder).__historyLabDb = next;
  fileWrite(next);
}

export async function getEvents(): Promise<LogEvent[]> {
  const r = redis();
  if (!r) return fileDb().events;
  const rows = await r.lrange<string>(EVENTS_KEY, 0, -1);
  return rows.map((x) => JSON.parse(x) as LogEvent);
}

export async function countEvents(): Promise<number> {
  const r = redis();
  return r ? Number(await r.llen(EVENTS_KEY)) : fileDb().events.length;
}

export function logEvent(db: DB, actor: string, type: string, data?: Record<string, unknown>) {
  const ev: LogEvent = { at: now(), actor, type, ...(data ? { data } : {}) };
  db.events.push(ev);
}

export function now() {
  return new Date().toISOString();
}

export function newId(prefix = "") {
  return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function emptyL4(): L4Pair {
  return {
    step: 1,
    question: "",
    comparisonNote: "",
    messages: [],
    links: [],
    ranking: [],
    draft: "",
    draftVersions: [],
    reflection: "",
    updatedAt: now(),
  };
}

export function getL4(db: DB, pairId: string): L4Pair {
  if (!db.l4[pairId]) db.l4[pairId] = emptyL4();
  return db.l4[pairId];
}

/** 3차시 학생 기록 (1인 학습). 없으면 새로 만든다. */
export function getL3Student(db: DB, code: string): L3Student {
  db.l3Students ??= {};
  return (db.l3Students[code] ??= { summaries: {}, messages: [], cardViews: [], startedAt: now(), updatedAt: now() });
}

/**
 * 짝 두 사람의 3차시 기록에서 4차시가 불러오는 조 기록을 다시 만든다. 시연 기록, 교사 입력은 이때 바뀐다.
 * 두 학생이 모두 썼으면 firstThought, summaries는 "2101: …" 꼴로 한 줄씩 잇는다.
 */
export function syncL3Pair(db: DB, pairId: string) {
  const members = pairMembers(db, pairId);
  const recs = members.map((c) => [c, db.l3Students?.[c]] as const).filter(([, r]) => r);
  if (!recs.length) return;
  const join = (rows: [string, string][]) =>
    rows.length === 1 ? rows[0][1] : rows.map(([code, text]) => `${code}: ${text}`).join("\n");
  const firstThoughts: Record<string, L3Text> = {};
  const summariesBy: Record<string, Partial<Record<ExpertId, L3Text>>> = {};
  for (const [c, r] of recs) {
    if (r!.firstThought?.text.trim()) firstThoughts[c] = r!.firstThought;
    summariesBy[c] = r!.summaries;
  }
  const summaries: L3Pair["summaries"] = {};
  for (const e of EXPERT_IDS) {
    const rows = recs.map(([c, r]) => [c, r!.summaries[e]?.text.trim() ?? ""] as [string, string]).filter(([, t]) => t);
    if (rows.length) summaries[e] = join(rows);
  }
  db.l3[pairId] = {
    firstThought: join(Object.entries(firstThoughts).map(([c, t]) => [c, t.text.trim()])),
    summaries,
    visited: EXPERT_IDS.filter((e) => recs.some(([, r]) => r!.messages.some((m) => m.expert === e && m.role === "student"))),
    firstThoughts,
    summariesBy,
    updatedAt: now(),
  };
}

/** 마지막 AI 호출 결과를 남긴다. 실패는 이벤트 로그에도 쌓는다. */
export function recordAi(db: DB, status: Omit<AiStatus, "at">, actor = "system") {
  db.aiStatus = { at: now(), ...status };
  if (!status.ok) logEvent(db, actor, "ai.error", { ...status });
}

export function findStudent(db: DB, code: string) {
  return db.students.find((s) => s.code.toUpperCase() === code.trim().toUpperCase());
}

export function pairMembers(db: DB, pairId: string) {
  return db.students.filter((s) => s.pair === pairId).map((s) => s.code);
}

export function classSettings(db: DB, cls: string): ClassSettings {
  return (db.classSettings[cls] ??= { activeLesson: 0, boardPublished: false, l5CaseOpen: false, l5IndividualClosed: false });
}
