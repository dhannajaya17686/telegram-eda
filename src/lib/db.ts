import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

export const DATA_DIR = path.join(process.cwd(), "data");
export const SOURCE_DIR = path.join(DATA_DIR, "source");
const DB_PATH = process.env.DATABASE_PATH || path.join(DATA_DIR, "review.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  createSchema(db);
  return db;
}

function createSchema(d: Database.Database) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('coder', 'admin'))
    );

    -- Themes, sub-topics and representative examples come from the workbook.
    CREATE TABLE IF NOT EXISTS themes (
      id TEXT PRIMARY KEY,               -- '1'..'9' or 'NOISE'
      ai_name TEXT NOT NULL,
      post_count INTEGER NOT NULL DEFAULT 0,
      subtopic_count INTEGER NOT NULL DEFAULT 0,
      languages TEXT NOT NULL DEFAULT '',
      top_channels TEXT NOT NULL DEFAULT '',
      period TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS subtopics (
      id INTEGER PRIMARY KEY,            -- cluster id from the corpus
      theme_id TEXT NOT NULL,
      post_count INTEGER NOT NULL DEFAULT 0,
      languages TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '[]', -- JSON [{lang, terms[]}]
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS examples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      theme_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      selection TEXT NOT NULL CHECK (selection IN ('top', 'random')),
      subtopic_id INTEGER,
      post_id TEXT,
      channel TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL DEFAULT '',
      lang TEXT NOT NULL DEFAULT '',
      views INTEGER NOT NULL DEFAULT 0,
      forwards INTEGER NOT NULL DEFAULT 0,
      text TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_examples_theme ON examples(theme_id, seq);

    -- Full corpus from the parquet file.
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      theme_id TEXT NOT NULL,
      subtopic_id INTEGER NOT NULL,      -- -1 = no sub-topic
      channel TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL DEFAULT '',
      lang TEXT NOT NULL DEFAULT '',
      views INTEGER NOT NULL DEFAULT 0,
      forwards INTEGER NOT NULL DEFAULT 0,
      followers INTEGER NOT NULL DEFAULT 0,
      text TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_posts_theme ON posts(theme_id, views DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_lang ON posts(lang);

    -- One review per coder per theme.
    CREATE TABLE IF NOT EXISTS reviews (
      theme_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      decision TEXT NOT NULL CHECK (decision IN ('accept', 'reject')),
      own_name TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (theme_id, user_id)
    );

    -- Human codes: each coder groups themes / sub-topics into main topics.
    CREATE TABLE IF NOT EXISTS human_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS code_assignments (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL CHECK (item_type IN ('theme', 'subtopic')),
      item_id TEXT NOT NULL,
      code_id INTEGER NOT NULL REFERENCES human_codes(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, item_type, item_id)
    );

    -- Agreed outcome after the consensus meeting (admin).
    CREATE TABLE IF NOT EXISTS final_names (
      theme_id TEXT PRIMARY KEY,
      final_name TEXT NOT NULL DEFAULT '',
      definition TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Shared translation cache, keyed by text hash + target language.
    CREATE TABLE IF NOT EXISTS translations (
      hash TEXT NOT NULL,
      target TEXT NOT NULL,
      text TEXT NOT NULL,
      provider TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (hash, target)
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function getMeta(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setMeta(key: string, value: string) {
  getDb()
    .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}
