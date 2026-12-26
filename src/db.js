import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path = 'data/monitor.db') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS transformers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kva REAL NOT NULL, profile TEXT NOT NULL,
      last_seq INTEGER NOT NULL DEFAULT 0, state TEXT, received_at INTEGER);
    CREATE TABLE IF NOT EXISTS samples (
      tx TEXT NOT NULL REFERENCES transformers(id), t INTEGER NOT NULL,
      load REAL NOT NULL, ambient REAL NOT NULL, top_oil REAL NOT NULL, model_oil REAL NOT NULL,
      hot_spot REAL NOT NULL, ageing REAL NOT NULL, cusum REAL NOT NULL,
      PRIMARY KEY (tx, t)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS alarms (
      id INTEGER PRIMARY KEY, tx TEXT NOT NULL REFERENCES transformers(id), kind TEXT NOT NULL,
      opened INTEGER NOT NULL, closed INTEGER, peak REAL NOT NULL,
      ack_by TEXT, ack_note TEXT, ack_at INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS one_open_alarm ON alarms(tx, kind) WHERE closed IS NULL;
    CREATE TABLE IF NOT EXISTS users (
      name TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('viewer','engineer')),
      salt BLOB NOT NULL, hash BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(name), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, user TEXT, action TEXT NOT NULL, detail TEXT);
  `);
  return db;
}

export const audit = (db, user, action, detail = null) =>
  db.prepare('INSERT INTO audit (at, user, action, detail) VALUES (?,?,?,?)').run(Date.now(), user, action, detail);
