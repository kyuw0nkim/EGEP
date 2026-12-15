import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { createSeed } from "./seed";
import { EXPERT_IDS, type AiStatus, type ClassSettings, type DB, type ExpertId, type L3Pair, type L3Student, type L3Text, type L4Pair, type LogEvent } from "./types";

/**
 * 저장소. Redis에서 3·4차시는 조별로 분리한다.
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
      throw new Error("저장소가 설정되지 않았습니다. Vercel 프로젝트의 Storage 탭에서 Upstash Redis를 연결한 뒤 다시 배포해 주세요.");
    }
    return null;
  }
  const g = globalThis as Holder;
  // 값을 직접 JSON 문자열로 다루므로 라이브러리의 자동 변환은 끈다.
  g.__historyLabRedis ??= new Redis({ url: REDIS_URL, token: REDIS_TOKEN, automaticDeserialization: false });
  return g.__historyLabRedis;
}

// 한 해시의 조별 필드에 3·4차시를 보관한다. 기존 JSON은 최초 전환 시 보존한다.
const STORE = "historylab:pairs:v1";
const keys = [STORE, EVENTS_KEY, DATA_KEY, VER_KEY];
const READ = `
local meta = redis.call('HGET', KEYS[1], 'lesson')
if not meta then return {} end
if ARGV[1] == '' then return redis.call('HGETALL', KEYS[1]) end
local id = redis.call('HGET', KEYS[1], 'student:' .. ARGV[1])
local field = 'pair:' .. (id or '')
return {'meta',meta,'epoch',redis.call('HGET',KEYS[1],'epoch'),field,redis.call('HGET',KEYS[1],field) or ''}`;

// 전체 저장은 모든 쓰기와, 조 저장은 전체 변경 및 같은 조의 쓰기와만 충돌한다.
const WRITE = `
local key = KEYS[1]
local mode = ARGV[1]
local rev = redis.call('HGET', key, 'rev') or '0'
if mode == 'init' then
  if rev ~= '0' or (redis.call('GET',KEYS[4]) or '') ~= ARGV[2] then return 0 end
elseif mode == 'full' and rev ~= ARGV[2] then return 0
elseif mode == 'pair' then
  if redis.call('HGET',key,'epoch') ~= ARGV[2] or
     (redis.call('HGET',key,ARGV[4]) or '') ~= ARGV[3] then return 0 end
end
if mode ~= 'pair' then
  local epoch = redis.call('HGET',key,'epoch')
  if mode ~= 'full' or redis.call('HGET',key,'lesson') ~= ARGV[7] then
    epoch = tostring(tonumber(rev)+1)
  end
  redis.call('DEL',key)
  redis.call('HSET',key,'epoch',epoch)
end
if mode == 'reset' then redis.call('DEL',KEYS[2],KEYS[3],KEYS[4]) end
local n = tonumber(ARGV[5])
for i=6,5+n,2 do redis.call('HSET',key,ARGV[i],ARGV[i+1]) end
redis.call('HSET',key,'rev',tostring(tonumber(rev)+1))
for i=6+n,#ARGV do redis.call('RPUSH',KEYS[2],ARGV[i]) end
return 1`;

/** 조 필드: 4차시가 불러오는 3차시 조 기록, 4차시 기록, 그리고 짝 두 사람의 3차시 개인 기록(1인 학습) */
function pairData(db: DB, id: string) {
  const l3Students: Record<string, L3Student> = {};
  for (const s of db.students) if (s.pair === id && db.l3Students?.[s.code]) l3Students[s.code] = db.l3Students[s.code];
  return JSON.stringify({ l3: db.l3[id], l4: db.l4[id], l3Students });
}

function fields(db: DB, pair?: string) {
  const out: string[] = [];
  if (pair) out.push("pair:" + pair, pairData(db, pair));
  else {
    const { aiStatus: _, ...base } = db;
    // 첫 필드 값(ARGV[7])은 학생 화면에서 사용하는 공용 정보만 포함한다.
    const { version, settings, students, classes, classSettings, pairs, sources, factors } = db;
    out.push(
      "lesson",
      JSON.stringify({ version, settings, students, classes, classSettings, pairs, sources, factors, l3: {}, l4: {}, l3Students: {}, events: [] }),
    );
    out.push("meta", JSON.stringify({ ...base, l3: {}, l4: {}, l3Students: {}, events: [] }));
    for (const s of db.students) out.push("student:" + s.code.toUpperCase(), s.pair);
    const withL3 = db.students.filter((s) => db.l3Students?.[s.code]).map((s) => s.pair);
    for (const id of new Set([...Object.keys(db.l3), ...Object.keys(db.l4), ...withL3])) out.push("pair:" + id, pairData(db, id));
  }
  if (db.aiStatus) out.push("status", JSON.stringify(db.aiStatus));
  return out;
}

async function write(r: Redis, mode: "init" | "reset" | "full" | "pair", version: string, db: DB, pair?: string, previous = "") {
  const args = fields(db, pair);
  const events = db.events.map((e) => JSON.stringify(e));
  return Number(await r.eval(WRITE, keys, [mode, version, previous, "pair:" + (pair ?? ""), args.length, ...args, ...events])) === 1;
}

async function redisRead(r: Redis, code = "") {
  for (let i = 0; i < 3; i++) {
    const rows = await r.eval<string[], string[]>(READ, keys, [code.toUpperCase()]);
    if (!rows.length) {
      const [raw, ver] = await r.mget<[string | null, string | null]>(DATA_KEY, VER_KEY);
      const old = raw ? (JSON.parse(raw) as DB) : null;
      const db = old && isCurrent(old) ? withDefaults(old) : createSeed();
      db.events = []; // 기존 이벤트 리스트는 그대로 유지
      await write(r, "init", String(ver ?? ""), db);
      continue;
    }
    const data = new Map<string, string>();
    for (let j = 0; j < rows.length; j += 2) data.set(rows[j], rows[j + 1]);
    const db = withDefaults(JSON.parse(data.get("meta")!));
    if (data.has("status")) db.aiStatus = JSON.parse(data.get("status")!);
    for (const [k, v] of data) {
      if (!k.startsWith("pair:") || !v) continue;
      const id = k.slice(5);
      const p = JSON.parse(v);
      if (p.l3) db.l3[id] = p.l3;
      if (p.l4) db.l4[id] = p.l4;
      if (p.l3Students) Object.assign((db.l3Students ??= {}), p.l3Students);
    }
    return { db, data };
  }
  throw new Error("저장소를 초기화하지 못했습니다.");
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
const MAX_ATTEMPTS = 10;

async function redisMutate<T>(r: Redis, fn: (db: DB) => T): Promise<T> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { db, data } = await redisRead(r);
    const result = fn(db);
    if (await write(r, "full", data.get("rev")!, db)) return result;
    await sleep(15 + Math.random() * 60 * (attempt + 1));
  }
  throw new Error("동시에 저장하는 사람이 많아 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

// 요청 안에서 인증, 수업 확인, 저장, 응답 생성에 같은 스냅샷을 사용한다.
export async function studentSession(code: string) {
  const r = redis();
  const snapshot = r ? await redisRead(r, code) : { db: fileDb(), data: new Map<string, string>() };
  const { db, data } = snapshot;
  const student = findStudent(db, code);
  if (!student) return null;
  const id = student.pair;
  async function mutate(fn: (d: DB) => void) {
    if (!r) {
      fn(db);
      fileWrite(db);
      return;
    }
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      fn(db);
      if (await write(r, "pair", data.get("epoch")!, db, id, data.get("pair:" + id))) return;
      await sleep(20 + Math.random() * 60);
      const fresh = await redisRead(r, code);
      if (fresh.data.get("epoch") !== data.get("epoch")) throw new Error("수업 설정이 변경되었습니다. 새로고침해 주세요.");
      Object.assign(db, fresh.db);
      delete db.aiStatus;
      data.set("pair:" + id, fresh.data.get("pair:" + id) ?? "");
    }
    throw new Error("저장 요청이 겹쳤습니다. 다시 시도해 주세요.");
  }
  return { db, student, mutate };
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
    await write(r, "reset", "", next);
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

// 서버리스 인스턴스 간에도 429 대기 시간과 요청 수를 공유한다.
const localLimits = new Map<string, { until: number; times: number[] }>();
export async function aiCapacity(provider: string, pauseMs = 0) {
  const limit = Math.max(0, Math.floor(Number(process.env.AI_RPM_LIMIT) || 0));
  const r = redis();
  const time = Date.now();
  if (r) {
    const key = "historylab:ai:" + provider;
    return Number(
      await r.eval(
        `
      local ttl = redis.call('PTTL',KEYS[1])
      local pause = tonumber(ARGV[1])
      if pause > ttl and pause > 0 then
        redis.call('SET',KEYS[1],'1','PX',pause)
        return pause
      end
      if ttl > 0 then return ttl end
      local limit = tonumber(ARGV[2])
      if limit > 0 then
        redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',tonumber(ARGV[3])-60000)
        if redis.call('ZCARD',KEYS[2]) >= limit then return 60000 end
        redis.call('ZADD',KEYS[2],ARGV[3],ARGV[4])
        redis.call('EXPIRE',KEYS[2],60)
      end
      return 0`,
        [key + ":pause", key + ":recent"],
        [pauseMs, limit, time, newId()],
      ),
    );
  }
  const state = localLimits.get(provider) ?? { until: 0, times: [] };
  localLimits.set(provider, state);
  if (pauseMs) state.until = Math.max(state.until, time + pauseMs);
  if (state.until > time) return state.until - time;
  if (limit) {
    state.times = state.times.filter((t) => t > time - 60000);
    if (state.times.length >= limit) return 60000;
    state.times.push(time);
  }
  return 0;
}
