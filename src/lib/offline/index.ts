import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { Directory, File, Paths } from "expo-file-system";
import { AppState } from "react-native";
import { create } from "zustand";
import { api, authHeaders, isNetworkError } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";
import { refreshTokens, useAuth } from "@/lib/auth";
import { db, getKv, setKv } from "./db";
import { extension, filesFor, safe, type Wanted } from "./plan";
import type { FileRow, LocalCopy, OfflineItem, OfflineLibrary, Subscription, SubscriptionKind } from "./types";

export type { LocalCopy, OfflineItem, Subscription, SubscriptionKind } from "./types";
export { filesFor } from "./plan";

// ---------------------------------------------------------------- settings

export type OfflineSettings = { allowCellular: boolean; videoDefault: boolean; cacheLimit: number };
const defaultSettings: OfflineSettings = { allowCellular: false, videoDefault: true, cacheLimit: 2 * 1024 ** 3 };

// ---------------------------------------------------------------- state

export type ItemOffline = {
  /** none: not subscribed; queued/downloading: in progress; done: every needed file is local; failed: last attempt failed. */
  state: "none" | "queued" | "downloading" | "done" | "failed" | "unavailable";
  progress: number;
  bytes: number;
  /** Subscriptions that hold this record. */
  holders: number;
};

type SyncPhase = "idle" | "library" | "playlists" | "files" | "waiting-wifi" | "offline" | "error";

type OfflineState = {
  loaded: boolean;
  /** Listening-only mode: no network, the server does not answer, or the sign-in was revoked. */
  online: boolean;
  /** The phone has a network connection. */
  network: boolean;
  /** The network is up but Hibiki does not answer. */
  serverDown: boolean;
  wifi: boolean;
  phase: SyncPhase;
  message: string | null;
  lastSync: number | null;
  revision: string | null;
  settings: OfflineSettings;
  subscriptions: Subscription[];
  items: Record<string, ItemOffline>;
  /** Snapshot of the whole library for browsing without network. */
  snapshot: Record<string, OfflineItem>;
  snapshotOrder: string[];
  playlistIds: Record<string, string[]>;
  playlistTitles: Record<string, string>;
  totals: { bytes: number; files: number; queued: number; queuedBytes: number; failed: number; cacheBytes: number };
  current: { key: string; title: string; written: number; total: number } | null;
};

export const useOffline = create<OfflineState>(() => ({
  loaded: false, online: true, network: true, serverDown: false, wifi: true, phase: "idle", message: null, lastSync: null, revision: null,
  settings: defaultSettings, subscriptions: [], items: {}, snapshot: {}, snapshotOrder: [], playlistIds: {},
  playlistTitles: {}, totals: { bytes: 0, files: 0, queued: 0, queuedBytes: 0, failed: 0, cacheBytes: 0 }, current: null,
}));

export function useOnline(): boolean {
  return useOffline(s => s.online);
}

/** Changes need the network (owner, В6): screens disable edits when this is false. */
export function useCanEdit(): boolean {
  return useOffline(s => s.online);
}

export function isOnline(): boolean {
  return useOffline.getState().online;
}

// ---------------------------------------------------------------- files on disk

const root = () => new Directory(Paths.document, "offline");
const cacheRoot = () => new Directory(Paths.cache, "listened");
/**
 * Stored paths are re-based on the current folders: iOS moves the app's data
 * container to a new path on every app update, so an absolute path goes stale.
 */
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const inRoot = (path: string) => new File(root(), fileName(path)).uri;
const inCache = (path: string) => new File(cacheRoot(), fileName(path)).uri;

// ---------------------------------------------------------------- local copies for the player

const local = new Map<string, LocalCopy>();
const cached = new Map<string, { key: string; path: string }>();

/** Local files of a record: downloaded copy first; null when nothing is on the phone. */
export function localCopy(itemId: string): LocalCopy | undefined {
  return local.get(itemId);
}

/** Listened-cache copy of a record's sound (P06). */
export function cachedAudio(itemId: string, fileKey?: string): string | undefined {
  const entry = cached.get(itemId);
  if (!entry || (fileKey && entry.key !== fileKey)) return undefined;
  void db().then(d => d.runAsync("UPDATE cache_files SET last_used = ? WHERE file_key = ?", Date.now(), entry.key));
  return entry.path;
}

async function rebuildLocal() {
  const rows = await (await db()).getAllAsync<any>("SELECT * FROM files");
  const byItem = new Map<string, FileRow[]>();
  for (const raw of rows) {
    const row = toRow(raw);
    byItem.set(row.itemId, [...(byItem.get(row.itemId) ?? []), row]);
  }
  local.clear();
  const items: Record<string, ItemOffline> = {};
  const holders = holdersByItem();
  let bytes = 0, files = 0, queued = 0, queuedBytes = 0, failed = 0;
  for (const [itemId, list] of byItem) {
    const copy: LocalCopy = { complete: false };
    for (const row of list) {
      if (row.state !== "done") continue;
      if (row.role === "audio" && !copy.audio) {
        copy.audio = row.path;
        // A video record downloaded with video: its one file is both the sound and the picture.
        if (!row.key.endsWith(":sound") && row.path.endsWith(".mp4")) copy.video ??= row.path;
      }
      if (row.role === "video" && !copy.video) copy.video = row.path;
      if (row.role === "artwork" && !copy.artwork) copy.artwork = row.path;
    }
    const wanted = desired.get(itemId);
    const needed = wanted ? wanted.filter(f => f.role !== "artwork") : list.filter(r => r.role !== "artwork");
    const done = needed.every(f => list.some(r => r.key === f.key && r.state === "done"));
    copy.complete = !!copy.audio && done;
    if (copy.audio || copy.video) local.set(itemId, copy);
    const itemBytes = list.reduce((sum, r) => sum + (r.state === "done" ? (r.bytes ?? r.downloaded) : 0), 0);
    const total = needed.reduce((sum, f) => sum + (f.bytes ?? 0), 0);
    const have = needed.reduce((sum, f) => {
      const row = list.find(r => r.key === f.key);
      return sum + (row?.state === "done" ? (f.bytes ?? 0) : row?.downloaded ?? 0);
    }, 0);
    const anyFailed = list.some(r => r.state === "failed" && needed.some(f => f.key === r.key));
    const anyActive = list.some(r => r.state === "downloading");
    items[itemId] = {
      state: copy.complete ? "done" : anyActive ? "downloading" : anyFailed ? "failed" : "queued",
      progress: copy.complete ? 1 : total ? Math.min(1, have / total) : 0,
      bytes: itemBytes,
      holders: holders.get(itemId) ?? 0,
    };
    for (const row of list) {
      if (row.state === "done") { bytes += row.bytes ?? row.downloaded; files++; }
      else if (row.state === "failed") failed++;
      else if (row.state === "absent") continue;
      else { queued++; queuedBytes += Math.max(0, (row.bytes ?? 0) - row.downloaded); }
    }
  }
  for (const [itemId, count] of holders) {
    if (items[itemId]) continue;
    const item = useOffline.getState().snapshot[itemId];
    items[itemId] = { state: item && !item.playable ? "unavailable" : "queued", progress: 0, bytes: 0, holders: count };
  }
  const cacheRows = await (await db()).getAllAsync<{ file_key: string; item_id: string; path: string; bytes: number }>("SELECT * FROM cache_files");
  cached.clear();
  let cacheBytes = 0;
  for (const row of cacheRows) { cached.set(row.item_id, { key: row.file_key, path: inCache(row.path) }); cacheBytes += row.bytes; }
  useOffline.setState({ items, totals: { bytes, files, queued, queuedBytes, failed, cacheBytes } });
}

function toRow(raw: any): FileRow {
  return { key: raw.key, itemId: raw.item_id, fileId: raw.file_id, role: raw.role, url: raw.url, bytes: raw.bytes, hash: raw.hash,
    path: inRoot(raw.path), state: raw.state, downloaded: raw.downloaded, error: raw.error, updatedAt: raw.updated_at };
}

// ---------------------------------------------------------------- what the subscriptions need

let desired = new Map<string, Wanted[]>();

function holdersByItem(): Map<string, number> {
  const { subscriptions, snapshotOrder, snapshot, playlistIds } = useOffline.getState();
  const holders = new Map<string, number>();
  const add = (id: string) => holders.set(id, (holders.get(id) ?? 0) + 1);
  for (const sub of subscriptions) {
    if (sub.kind === "all") snapshotOrder.forEach(id => snapshot[id]?.playable && add(id));
    else if (sub.kind === "playlist") (playlistIds[sub.target] ?? []).forEach(add);
    else add(sub.target);
  }
  return holders;
}

function computeDesired(): Map<string, Wanted[]> {
  const { subscriptions, snapshot, snapshotOrder, playlistIds } = useOffline.getState();
  const videoFor = new Map<string, boolean>();
  const want = (id: string, video: boolean) => videoFor.set(id, (videoFor.get(id) ?? false) || video);
  for (const sub of subscriptions) {
    if (sub.kind === "all") snapshotOrder.forEach(id => want(id, sub.video));
    else if (sub.kind === "playlist") (playlistIds[sub.target] ?? []).forEach(id => want(id, sub.video));
    else want(sub.target, sub.video);
  }
  const result = new Map<string, Wanted[]>();
  for (const [id, video] of videoFor) {
    const item = snapshot[id];
    if (!item) continue;
    const files = filesFor(item, video);
    if (files.length) result.set(id, files);
  }
  return result;
}

/** Bytes still to download for a would-be subscription; used before «скачать всё» and big playlists. */
export function estimate(ids: string[], video: boolean): { bytes: number; items: number; unavailable: number } {
  const { snapshot } = useOffline.getState();
  let bytes = 0, items = 0, unavailable = 0;
  for (const id of ids) {
    const item = snapshot[id];
    if (!item?.playable) { unavailable++; continue; }
    items++;
    if (local.get(id)?.complete) continue;
    for (const file of filesFor(item, video)) bytes += file.bytes ?? 0;
  }
  return { bytes, items, unavailable };
}

export function freeSpace(): number {
  try { return Paths.availableDiskSpace; } catch { return Number.POSITIVE_INFINITY; }
}

// ---------------------------------------------------------------- subscriptions

export async function subscribe(kind: SubscriptionKind, target: string, title: string, video = useOffline.getState().settings.videoDefault) {
  await (await db()).runAsync(
    "INSERT OR REPLACE INTO subscriptions (kind, target, video, title, created_at) VALUES (?, ?, ?, ?, ?)",
    kind, target, video ? 1 : 0, title, Date.now());
  await loadSubscriptions();
  if (kind === "playlist" && !useOffline.getState().playlistIds[target] && isOnline()) await syncPlaylist(target).catch(() => undefined);
  await reconcile();
  void runQueue();
}

export async function unsubscribe(kind: SubscriptionKind, target: string) {
  await (await db()).runAsync("DELETE FROM subscriptions WHERE kind = ? AND target = ?", kind, target);
  await loadSubscriptions();
  await reconcile();
  // Another download may now need a file the removed one covered (a sound view instead of the video).
  void runQueue();
}

export async function setSubscriptionVideo(kind: SubscriptionKind, target: string, video: boolean) {
  await (await db()).runAsync("UPDATE subscriptions SET video = ? WHERE kind = ? AND target = ?", video ? 1 : 0, kind, target);
  await loadSubscriptions();
  await reconcile();
  void runQueue();
}

export function subscriptionOf(kind: SubscriptionKind, target: string): Subscription | undefined {
  return useOffline.getState().subscriptions.find(s => s.kind === kind && s.target === target);
}

async function loadSubscriptions() {
  const rows = await (await db()).getAllAsync<any>("SELECT * FROM subscriptions ORDER BY created_at");
  useOffline.setState({ subscriptions: rows.map(r => ({ kind: r.kind, target: r.target, video: !!r.video, title: r.title, createdAt: r.created_at })) });
}

export async function updateSettings(patch: Partial<OfflineSettings>) {
  const settings = { ...useOffline.getState().settings, ...patch };
  useOffline.setState({ settings });
  await setKv("settings", settings);
  if (patch.allowCellular) void runQueue();
  else if (patch.allowCellular === false && queue && !networkAllows()) stopCurrent();
  if (patch.cacheLimit !== undefined) await trimCache();
}

// ---------------------------------------------------------------- reconcile: queue new files, drop unused ones

const reconcileLock = { running: Promise.resolve() };
function reconcile(): Promise<void> {
  reconcileLock.running = reconcileLock.running.then(doReconcile, doReconcile);
  return reconcileLock.running;
}

async function doReconcile() {
  desired = computeDesired();
  const database = await db();
  const rows = (await database.getAllAsync<any>("SELECT * FROM files")).map(toRow);
  const existing = new Map(rows.map(r => [r.key, r]));
  const wantedKeys = new Set<string>();
  const now = Date.now();
  await root().create({ intermediates: true, idempotent: true });
  for (const list of desired.values())
    for (const file of list) {
      wantedKeys.add(file.key);
      if (existing.has(file.key)) {
        const row = existing.get(file.key)!;
        if (row.state !== "done" && row.url !== file.url)
          await database.runAsync("UPDATE files SET url = ?, state = 'queued', error = NULL WHERE key = ?", file.url, file.key);
        else if ((row.state === "failed" && now - row.updatedAt > 60_000) || (row.state === "absent" && now - row.updatedAt > 86_400_000))
          await database.runAsync("UPDATE files SET state = 'queued', error = NULL WHERE key = ?", file.key);
        continue;
      }
      const path = new File(root(), `${safe(file.key)}.${extension(file.mime, file.role, file.key.endsWith(":sound"))}`).uri;
      await database.runAsync(
        "INSERT INTO files (key, item_id, file_id, role, url, bytes, hash, path, state, downloaded, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?)",
        file.key, file.itemId, file.fileId, file.role, file.url, file.bytes, file.hash, path, now);
    }
  for (const row of rows) {
    if (wantedKeys.has(row.key)) continue;
    // A replaced file stays playable until its successor of the same role is on the phone (P04).
    const successor = desired.get(row.itemId)?.find(f => f.role === row.role);
    const successorDone = successor && (existing.get(successor.key)?.state === "done");
    if (successor && !successorDone && row.state === "done") continue;
    await removeFile(row);
  }
  await rebuildLocal();
}

async function removeFile(row: FileRow) {
  if (currentKey === row.key) stopCurrent();
  try { const file = new File(row.path); if (file.exists) file.delete(); } catch { /* already gone */ }
  try { const part = new File(`${row.path}.part`); if (part.exists) part.delete(); } catch { /* already gone */ }
  await (await db()).runAsync("DELETE FROM files WHERE key = ?", row.key);
}

/** Removes every downloaded file and subscription; the listened cache is cleared separately. */
export async function removeAllDownloads() {
  const database = await db();
  await database.runAsync("DELETE FROM subscriptions");
  await loadSubscriptions();
  for (const row of (await database.getAllAsync<any>("SELECT * FROM files")).map(toRow)) await removeFile(row);
  await reconcile();
}

// ---------------------------------------------------------------- download queue

let queue: Promise<void> | null = null;
let abort: AbortController | null = null;
let currentKey: string | null = null;
/** The owner pressed «Приостановить»: automatic triggers do not resume until «Продолжить». */
let userPaused = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
/** Transient failures per file in this run of the app; the third one marks the file failed. */
const transientFailures = new Map<string, number>();

/** Large files (media, app updates) go over Wi‑Fi, or any network when the owner allowed cellular. */
export function downloadNetworkAllowed(): boolean {
  const { network, wifi, settings } = useOffline.getState();
  return network && (wifi || settings.allowCellular);
}

function networkAllows(): boolean {
  const { online, wifi, settings } = useOffline.getState();
  return online && (wifi || settings.allowCellular);
}

/** Stops the file being downloaded; it goes back to the queue. */
function stopCurrent() {
  abort?.abort();
}

/**
 * Downloads queued files one by one. With a deadline (the OS background task) it returns by then:
 * a running queue is waited for, a new one stops its current file at the deadline.
 */
export function runQueue(deadline?: number): Promise<void> {
  if (!useAuth.getState().token || userPaused) return Promise.resolve();
  if (!queue) queue = drainQueue(deadline).finally(() => { queue = null; });
  if (!deadline) return queue;
  return Promise.race([queue, new Promise<void>(resolve => setTimeout(resolve, Math.max(0, deadline - Date.now())))]);
}

async function drainQueue(deadline?: number) {
  clearTimeout(retryTimer);
  const stopAt = deadline ? setTimeout(stopCurrent, Math.max(0, deadline - Date.now())) : undefined;
  try {
    const database = await db();
    for (;;) {
      if (userPaused || (deadline && Date.now() > deadline)) break;
      if (!networkAllows()) {
        const { online } = useOffline.getState();
        const pending = await database.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM files WHERE state IN ('queued','downloading')");
        if (pending?.n) useOffline.setState({ phase: online ? "waiting-wifi" : "offline" });
        break;
      }
      const next = await database.getFirstAsync<any>(
        "SELECT * FROM files WHERE state IN ('queued','downloading') ORDER BY CASE role WHEN 'audio' THEN 0 WHEN 'artwork' THEN 1 ELSE 2 END, updated_at LIMIT 1");
      if (!next) { if (useOffline.getState().phase === "files") useOffline.setState({ phase: "idle", current: null }); break; }
      const row = toRow(next);
      if (row.bytes && row.bytes > freeSpace() - 200 * 1024 ** 2) {
        await database.runAsync("UPDATE files SET state = 'failed', error = ?, updated_at = ? WHERE key = ?", "Недостаточно места на телефоне", Date.now(), row.key);
        useOffline.setState({ phase: "error", message: "Недостаточно места на телефоне: скачивание остановлено" });
        await rebuildLocal();
        break;
      }
      useOffline.setState({ phase: "files", message: null });
      const outcome = await download(row);
      if (outcome === "transient") {
        // The connection dropped: wait for the network instead of failing every queued file.
        retryTimer = setTimeout(() => void runQueue(), 30_000);
        break;
      }
    }
  } finally {
    clearTimeout(stopAt);
    if (useOffline.getState().phase === "files") useOffline.setState({ phase: "idle" });
    useOffline.setState({ current: null });
    await rebuildLocal();
  }
}

/** «Приостановить»: stops the current file and keeps the queue until «Продолжить». */
export function pauseDownloads() {
  userPaused = true;
  stopCurrent();
}

/** «Продолжить скачивание». */
export function resumeDownloads() {
  userPaused = false;
  void runQueue();
}

type Outcome = "done" | "failed" | "stopped" | "transient";

async function download(row: FileRow): Promise<Outcome> {
  const database = await db();
  await database.runAsync("UPDATE files SET state = 'downloading', updated_at = ? WHERE key = ?", Date.now(), row.key);
  const title = useOffline.getState().snapshot[row.itemId]?.title ?? row.itemId;
  useOffline.setState({ current: { key: row.key, title, written: 0, total: row.bytes ?? 0 } });
  await rebuildLocal();
  const part = new File(`${row.path}.part`);
  const controller = new AbortController();
  abort = controller;
  currentKey = row.key;
  let lastWrite = 0;
  try {
    if (part.exists) part.delete();
    const result = await File.downloadFileAsync(absoluteUrl(row.url), part, {
      headers: authHeaders(),
      idempotent: true,
      signal: controller.signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        useOffline.setState({ current: { key: row.key, title, written: bytesWritten, total: totalBytes > 0 ? totalBytes : row.bytes ?? 0 } });
        if (Date.now() - lastWrite > 1000) {
          lastWrite = Date.now();
          void database.runAsync("UPDATE files SET downloaded = ? WHERE key = ?", bytesWritten, row.key).catch(() => undefined);
        }
      },
    });
    if (controller.signal.aborted) throw new Error("stopped");
    const size = result.size ?? 0;
    if (row.bytes && row.role !== "artwork" && size !== row.bytes)
      throw new Error(`Размер файла не совпал: ${size} вместо ${row.bytes}`);
    const target = new File(row.path);
    if (target.exists) target.delete();
    result.move(target);
    const updated = await database.runAsync("UPDATE files SET state = 'done', downloaded = ?, bytes = ?, error = NULL, updated_at = ? WHERE key = ?",
      size, row.bytes ?? size, Date.now(), row.key);
    // The download was removed while the file was coming: do not leave an orphan behind.
    if (!updated.changes) try { target.delete(); } catch { /* ignore */ }
    transientFailures.delete(row.key);
    await reconcile();
    return "done";
  } catch (error) {
    try { if (part.exists) part.delete(); } catch { /* ignore */ }
    if (controller.signal.aborted) {
      await database.runAsync("UPDATE files SET state = 'queued', downloaded = 0, updated_at = ? WHERE key = ?", Date.now(), row.key);
      return "stopped";
    }
    const message = error instanceof Error ? error.message : String(error);
    const status = /\b([45]\d\d)\b/.exec(message)?.[1];
    // A record may simply have no artwork: that is not a failed download.
    const absent = row.role === "artwork" && status === "404";
    const failures = (transientFailures.get(row.key) ?? 0) + 1;
    // 401: the header went stale (queued before a renewal) — renew and try again; a refused renewal marks the sign-in.
    const stale = status === "401";
    if (stale) void refreshTokens();
    const transient = !absent && !message.startsWith("Размер файла") && (!status || stale || /^5/.test(status)) && failures < 3;
    if (transient) transientFailures.set(row.key, failures);
    await database.runAsync("UPDATE files SET state = ?, error = ?, downloaded = 0, updated_at = ? WHERE key = ?",
      transient ? "queued" : absent ? "absent" : "failed",
      absent ? null : status === "404" ? "Файл больше не доступен на сервере" : message, Date.now(), row.key);
    return transient ? "transient" : "failed";
  } finally {
    if (abort === controller) abort = null;
    currentKey = null;
  }
}

// ---------------------------------------------------------------- listened cache (P06)

let caching = false;
/** After an online listen, keeps the sound for repeat listens, within the cache limit. */
export async function cacheAfterPlay(itemId: string) {
  if (caching || local.get(itemId)?.audio || !networkAllows()) return;
  const item = useOffline.getState().snapshot[itemId];
  const wanted = item && filesFor(item, false).find(f => f.role === "audio");
  if (!wanted || cached.get(itemId)?.key === wanted.key) return;
  const limit = useOffline.getState().settings.cacheLimit;
  if (!limit || (wanted.bytes ?? 0) > limit / 4) return;
  caching = true;
  try {
    await cacheRoot().create({ intermediates: true, idempotent: true });
    const file = new File(cacheRoot(), `${safe(wanted.key)}.${extension(wanted.mime, "audio", wanted.key.endsWith(":sound"))}`);
    const result = await File.downloadFileAsync(absoluteUrl(wanted.url), file, { headers: authHeaders(), idempotent: true });
    const database = await db();
    const old = cached.get(itemId);
    if (old) {
      try { new File(old.path).delete(); } catch { /* ignore */ }
      await database.runAsync("DELETE FROM cache_files WHERE file_key = ?", old.key);
    }
    await database.runAsync("INSERT OR REPLACE INTO cache_files (file_key, item_id, path, bytes, last_used) VALUES (?, ?, ?, ?, ?)",
      wanted.key, itemId, result.uri, result.size ?? 0, Date.now());
    await trimCache();
  } catch {
    // The cache is an optimisation; a failed copy is simply not used.
  } finally {
    caching = false;
  }
}

async function trimCache() {
  const database = await db();
  const limit = useOffline.getState().settings.cacheLimit;
  const rows = await database.getAllAsync<{ file_key: string; path: string; bytes: number }>("SELECT * FROM cache_files ORDER BY last_used DESC");
  let total = 0;
  for (const row of rows) {
    total += row.bytes;
    if (total <= limit) continue;
    try { new File(inCache(row.path)).delete(); } catch { /* ignore */ }
    await database.runAsync("DELETE FROM cache_files WHERE file_key = ?", row.file_key);
  }
  await rebuildLocal();
}

export async function clearCache() {
  const database = await db();
  for (const row of await database.getAllAsync<{ path: string }>("SELECT path FROM cache_files")) {
    try { new File(inCache(row.path)).delete(); } catch { /* ignore */ }
  }
  await database.runAsync("DELETE FROM cache_files");
  await rebuildLocal();
}

// ---------------------------------------------------------------- metadata sync

const syncHooks = new Set<() => Promise<void>>();
/** Work that waits for the network, e.g. pending listening history. */
export function onSync(hook: () => Promise<void>) {
  syncHooks.add(hook);
  return () => syncHooks.delete(hook);
}

let syncing: Promise<boolean> | null = null;

export async function sync(reason = "manual", deadline?: number): Promise<void> {
  syncing ??= doSync(reason).finally(() => { syncing = null; });
  if (await syncing) await runQueue(deadline);
}

/** Metadata only: snapshot, playlists, reconcile. Downloads run in the queue afterwards. */
async function doSync(_reason: string): Promise<boolean> {
  if (!useAuth.getState().token || useAuth.getState().expired) return false;
  if (!useOffline.getState().network) { useOffline.setState({ phase: "offline" }); return false; }
  try {
    useOffline.setState({ phase: "library", message: null });
    const library = await api<OfflineLibrary>("/offline/library");
    if (useOffline.getState().serverDown) setServerDown(false);
    await storeSnapshot(library);
    useOffline.setState({ phase: "playlists" });
    await syncPlaylists();
    await setKv("lastSync", Date.now());
    useOffline.setState({ lastSync: Date.now(), revision: library.revision, phase: "idle" });
    await reconcile();
    for (const hook of syncHooks) await hook().catch(() => undefined);
  } catch (error) {
    const status = (error as { status?: number }).status;
    if ((isNetworkError(error) || (status && status >= 502 && status <= 504)) && useOffline.getState().network) { setServerDown(true); return false; }
    useOffline.setState({ phase: isOnline() ? "error" : "offline", message: error instanceof Error ? error.message : String(error) });
    return false;
  }
  return true;
}

async function storeSnapshot(library: OfflineLibrary) {
  const database = await db();
  await database.withTransactionAsync(async () => {
    await database.runAsync("DELETE FROM offline_items");
    let position = 0;
    for (const item of library.items)
      await database.runAsync("INSERT INTO offline_items (id, json, position) VALUES (?, ?, ?)", item.id, JSON.stringify(item), position++);
  });
  const snapshot: Record<string, OfflineItem> = {};
  for (const item of library.items) snapshot[item.id] = item;
  useOffline.setState({ snapshot, snapshotOrder: library.items.map(i => i.id) });
}

async function syncPlaylists() {
  const { playlists } = await api<{ playlists: { id: string; title: string }[] }>("/playlists");
  const database = await db();
  const keep = new Set(playlists.map(p => p.id));
  const ids: Record<string, string[]> = { ...useOffline.getState().playlistIds };
  const titles: Record<string, string> = {};
  for (const p of playlists) titles[p.id] = p.title;
  let index = 0;
  const work = playlists.map(p => p);
  const workers = Array.from({ length: 4 }, async () => {
    for (;;) {
      const p = work[index++];
      if (!p) return;
      try {
        const playback = await api<{ ids: string[] }>(`/playlists/${encodeURIComponent(p.id)}/playback`);
        ids[p.id] = playback.ids;
        await database.runAsync("INSERT OR REPLACE INTO playlists (id, json, item_ids, synced_at) VALUES (?, ?, ?, ?)",
          p.id, JSON.stringify(p), JSON.stringify(playback.ids), Date.now());
      } catch { /* keep the previous composition */ }
    }
  });
  await Promise.all(workers);
  for (const id of Object.keys(ids)) if (!keep.has(id)) {
    delete ids[id];
    await database.runAsync("DELETE FROM playlists WHERE id = ?", id);
  }
  // A deleted playlist drops its subscription; its files go unless something else holds them.
  for (const sub of useOffline.getState().subscriptions)
    if (sub.kind === "playlist" && !keep.has(sub.target)) await database.runAsync("DELETE FROM subscriptions WHERE kind = 'playlist' AND target = ?", sub.target);
  await loadSubscriptions();
  useOffline.setState({ playlistIds: ids, playlistTitles: titles });
}

async function syncPlaylist(id: string) {
  const playback = await api<{ ids: string[] }>(`/playlists/${encodeURIComponent(id)}/playback`);
  useOffline.setState(s => ({ playlistIds: { ...s.playlistIds, [id]: playback.ids } }));
}

// ---------------------------------------------------------------- start

async function loadAll() {
  const database = await db();
  const settings = { ...defaultSettings, ...(await getKv<Partial<OfflineSettings>>("settings", {})) };
  const rows = await database.getAllAsync<{ id: string; json: string }>("SELECT id, json FROM offline_items ORDER BY position");
  const snapshot: Record<string, OfflineItem> = {};
  for (const row of rows) snapshot[row.id] = JSON.parse(row.json);
  const playlistRows = await database.getAllAsync<{ id: string; json: string; item_ids: string | null }>("SELECT * FROM playlists");
  const playlistIds: Record<string, string[]> = {}, playlistTitles: Record<string, string> = {};
  for (const row of playlistRows) {
    if (row.item_ids) playlistIds[row.id] = JSON.parse(row.item_ids);
    playlistTitles[row.id] = JSON.parse(row.json).title;
  }
  useOffline.setState({ settings, snapshot, snapshotOrder: rows.map(r => r.id), playlistIds, playlistTitles,
    lastSync: await getKv<number | null>("lastSync", null) });
  await loadSubscriptions();
  // Interrupted downloads start again.
  await database.runAsync("UPDATE files SET state = 'queued', downloaded = 0 WHERE state = 'downloading'");
  desired = computeDesired();
  await rebuildLocal();
  useOffline.setState({ loaded: true });
}

function applyNet(state: NetInfoState, kick = true) {
  const network = state.isConnected !== false && state.isInternetReachable !== false;
  const wifi = state.type === "wifi" || state.type === "ethernet";
  const { network: was, serverDown } = useOffline.getState();
  const online = network && !serverDown && !useAuth.getState().expired;
  useOffline.setState({ network, online, wifi, ...(online ? {} : { phase: "offline" as const }) });
  if (queue && !networkAllows()) stopCurrent();
  if (!kick) return;
  if (network && (!was || serverDown)) void sync("network");
  else if (online) void runQueue();
}

let serverRetry: ReturnType<typeof setTimeout> | undefined;

/** The network is up but the server does not answer: listen offline and keep asking. */
function setServerDown(down: boolean) {
  clearTimeout(serverRetry);
  serverRetry = undefined;
  const { network } = useOffline.getState();
  useOffline.setState({ serverDown: down, online: network && !down && !useAuth.getState().expired, ...(down ? { phase: "offline" as const } : {}) });
  if (down) serverRetry = setTimeout(() => void sync("server-retry"), 20_000);
}

export function startOffline(): () => void {
  let stopped = false;
  void import("./background").then(m => m.registerBackgroundSync()).catch(() => undefined);
  void loadAll().then(() => {
    if (stopped) return;
    void NetInfo.fetch().then(state => { applyNet(state); void sync("start"); });
  });
  const net = NetInfo.addEventListener(state => !stopped && applyNet(state));
  const app = AppState.addEventListener("change", state => { if (state === "active") void sync("foreground"); });
  // A revoked sign-in is listening-only until the owner signs in again.
  const auth = useAuth.subscribe((state, previous) => {
    if (state.expired === previous.expired) return;
    const { network, serverDown } = useOffline.getState();
    useOffline.setState({ online: network && !serverDown && !state.expired, ...(state.expired ? { phase: "offline" as const } : {}) });
    if (!state.expired && state.token) void sync("signin");
  });
  void import("@/lib/query").then(m => m.onServerUnreachable(() => { if (!useOffline.getState().serverDown) void sync("unreachable"); }));
  return () => { stopped = true; net(); app.remove(); auth(); stopCurrent(); };
}

/** One-shot work for the OS background task: load, sync metadata and download for a limited time. */
export async function backgroundSync(budgetMs = 25_000) {
  if (!useOffline.getState().loaded) await loadAll();
  // The task has a time budget: the queue starts from sync with its deadline, not from the network event.
  applyNet(await NetInfo.fetch(), false);
  await sync("background", Date.now() + budgetMs);
}
