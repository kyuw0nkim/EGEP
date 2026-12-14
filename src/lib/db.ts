import fs from "node:fs";
import path from "node:path";
import { createSeed } from "./seed";
import type { ClassSettings, DB, L4Pair, LogEvent } from "./types";

/**
 * 파일 하나(JSON)에 전체 데이터를 저장하는 단순 저장소.
 * 다섯 반(130명) 규모의 수업과 개발용으로 충분하며,
 * 이후 Supabase(Postgres)로 옮길 때는 이 파일의 함수만 바꾸면 된다.
 */

const FILE = process.env.DATA_FILE || path.join(process.cwd(), "data", "db.json");

type Holder = typeof globalThis & { __historyLabDb?: DB };

function load(): DB {
  try {
    const raw = fs.readFileSync(FILE, "utf8");
    const parsed = JSON.parse(raw) as DB;
    const seed = createSeed();
    if (parsed.version !== seed.version) {
      // 반 구성이 없던 예전 형식(학생 코드 S01 등)은 옮기지 않고 따로 보관한 뒤 새로 시작한다.
      fs.copyFileSync(FILE, `${FILE}.v${parsed.version ?? 0}.bak`);
      write(seed);
      return seed;
    }
    // 새 필드가 추가된 경우를 위해 기본값과 합친다.
    return { ...seed, ...parsed, settings: { ...seed.settings, ...parsed.settings } };
  } catch {
    const seed = createSeed();
    write(seed);
    return seed;
  }
}

function write(data: DB) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, FILE);
}

export function getDb(): DB {
  const g = globalThis as Holder;
  if (!g.__historyLabDb) g.__historyLabDb = load();
  return g.__historyLabDb;
}

/** 데이터를 바꾸고 바로 파일에 저장한다. */
export function mutate<T>(fn: (db: DB) => T): T {
  const db = getDb();
  const result = fn(db);
  write(db);
  return result;
}

export function replaceDb(next: DB) {
  (globalThis as Holder).__historyLabDb = next;
  write(next);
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

export function classSettings(db: DB, cls: string): ClassSettings {
  return (db.classSettings[cls] ??= { activeLesson: 0, boardPublished: false, l5TeamOpen: false, l5IndividualClosed: false });
}

export function findStudent(db: DB, code: string) {
  return db.students.find((s) => s.code.toUpperCase() === code.trim().toUpperCase());
}

export function pairMembers(db: DB, pairId: string) {
  return db.students.filter((s) => s.pair === pairId).map((s) => s.code);
}

export function teamOfPair(db: DB, pairId: string) {
  return db.pairs.find((p) => p.id === pairId)?.team ?? "";
}

export function teamPairs(db: DB, teamId: string) {
  return db.pairs.filter((p) => p.team === teamId).map((p) => p.id);
}

export function teamMembers(db: DB, teamId: string) {
  const pairs = new Set(teamPairs(db, teamId));
  return db.students.filter((s) => pairs.has(s.pair)).map((s) => s.code);
}
