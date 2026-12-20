import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
export const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'giaovien',      -- admin | totruong | giaovien
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS source_exams (
  id TEXT PRIMARY KEY,
  lop INTEGER NOT NULL,
  ten TEXT NOT NULL,
  nguon TEXT,
  file TEXT,
  so_cau TEXT,
  origin TEXT NOT NULL DEFAULT 'repo',          -- repo | upload
  uploaded_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  lop INTEGER NOT NULL,
  part TEXT NOT NULL,
  no INTEGER NOT NULL,
  type TEXT NOT NULL,                           -- TN | DS | TLN | TL
  tex TEXT NOT NULL,
  plain TEXT,
  choices TEXT,
  correct TEXT,
  shortans TEXT,
  has_figure INTEGER NOT NULL DEFAULT 0,
  figure_in_solution INTEGER NOT NULL DEFAULT 0,
  images TEXT,
  no_shuffle INTEGER NOT NULL DEFAULT 0,
  missing_answer INTEGER NOT NULL DEFAULT 0,
  warnings TEXT,
  bai TEXT,
  muc TEXT,
  items TEXT,                                   -- ĐS: [{bai, muc}] cho 4 ý
  tag_source TEXT NOT NULL DEFAULT 'auto',      -- auto | phantich | manual
  review TEXT NOT NULL DEFAULT 'cho_duyet',     -- cho_duyet | da_duyet
  reviewed_by INTEGER,
  reviewed_at TEXT,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS q_cell ON questions(lop, bai, muc, type);
CREATE TABLE IF NOT EXISTS matrices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  lop INTEGER NOT NULL,
  ten TEXT NOT NULL,
  data TEXT NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS exam_sets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  lop INTEGER NOT NULL,
  ten TEXT NOT NULL,
  matrix TEXT NOT NULL,
  options TEXT NOT NULL,
  versions TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Bổ sung cột cho CSDL cũ: độ tin cậy nhãn, cờ cần duyệt, ghi chú nhãn
for (const [col, def] of [['tag_confidence', 'TEXT'], ['tag_flag', 'INTEGER NOT NULL DEFAULT 0'], ['tag_note', 'TEXT']]) {
  const cols = db.prepare('PRAGMA table_info(questions)').all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE questions ADD COLUMN ${col} ${def}`);
}

export const J = (s, fallback = null) => { if (s == null) return fallback; try { return JSON.parse(s); } catch { return fallback; } };

export function audit(userId, action, target, detail) {
  db.prepare('INSERT INTO audit (user_id, action, target, detail) VALUES (?, ?, ?, ?)')
    .run(userId ?? null, action, target ?? null, detail == null ? null : JSON.stringify(detail));
}

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
