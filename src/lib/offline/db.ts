import * as SQLite from "expo-sqlite";

let opened: Promise<SQLite.SQLiteDatabase> | undefined;

/** Local store of Ougi: library snapshot, subscriptions, downloaded files, cache and pending history. */
export function db(): Promise<SQLite.SQLiteDatabase> {
  opened ??= (async () => {
    const database = await SQLite.openDatabaseAsync("ougi.db");
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS offline_items (id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL, position INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS playlists (id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL, item_ids TEXT, synced_at INTEGER);
      CREATE TABLE IF NOT EXISTS subscriptions (kind TEXT NOT NULL, target TEXT NOT NULL, video INTEGER NOT NULL,
        title TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (kind, target));
      CREATE TABLE IF NOT EXISTS files (key TEXT PRIMARY KEY NOT NULL, item_id TEXT NOT NULL, file_id TEXT NOT NULL,
        role TEXT NOT NULL, url TEXT NOT NULL, bytes INTEGER, hash TEXT, path TEXT NOT NULL, state TEXT NOT NULL,
        downloaded INTEGER NOT NULL DEFAULT 0, error TEXT, updated_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS files_item ON files(item_id);
      CREATE TABLE IF NOT EXISTS cache_files (file_key TEXT PRIMARY KEY NOT NULL, item_id TEXT NOT NULL, path TEXT NOT NULL,
        bytes INTEGER NOT NULL, last_used INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS history_queue (id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL, created_at INTEGER NOT NULL);
    `);
    return database;
  })();
  return opened;
}

export async function getKv<T>(key: string, fallback: T): Promise<T> {
  const row = await (await db()).getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = ?", key);
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export async function setKv(key: string, value: unknown) {
  await (await db()).runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)", key, JSON.stringify(value));
}
