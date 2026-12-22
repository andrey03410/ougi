import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { Directory, DownloadTask, File, Paths } from "expo-file-system";
import { AppState, Platform } from "react-native";
import { create } from "zustand";
import { fileSha256, takePauseRequest } from "ougi-downloads";
import { api, authHeaders, isNetworkError } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";
import { refreshTokens, restoreSession, useAuth } from "@/lib/auth";
import { formatBytes, plural } from "@/lib/format";
import { db, getKv, setKv } from "./db";
import { chunks, itemState, Ledger, noTotals, resumable, resumeOffset, stalled, type FileTotals, type ItemOffline } from "./ledger";
import { extension, filesFor, safe, type Wanted } from "./plan";
import type { SyncPhase } from "./status";
import { downloadsReleased, holdDownloads, idleDownloads, onDownloadsPaused, releaseDownloads, reportDownloads } from "./session";
import type { FileRow, LocalCopy, OfflineItem, OfflineLibrary, Subscription, SubscriptionKind } from "./types";

export type { LocalCopy, OfflineItem, Subscription, SubscriptionKind } from "./types";
export type { ItemOffline } from "./ledger";
export { filesFor } from "./plan";
export { downloadStatus } from "./status";

// ---------------------------------------------------------------- settings

export type OfflineSettings = { allowCellular: boolean; videoDefault: boolean; cacheLimit: number };
const defaultSettings: OfflineSettings = { allowCellular: false, videoDefault: true, cacheLimit: 2 * 1024 ** 3 };

// ---------------------------------------------------------------- state

type OfflineState = {
  loaded: boolean;
  /** Listening-only mode: no network, the server does not answer, or the sign-in was revoked. */
  online: boolean;
  /** The phone has a network connection. */
  network: boolean;
  /** The network is up but Hibiki does not answer. */
  serverDown: boolean;
  wifi: boolean;
  /** The library refresh, or why files wait. Files being downloaded: `running`. */
  phase: SyncPhase;
  /** The queue is downloading or about to retry. */
  running: boolean;
  /** The owner pressed «Приостановить». */
  paused: boolean;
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
  totals: FileTotals & { cacheBytes: number };
  /** Files being downloaded now. */
  active: { key: string; title: string; written: number; total: number }[];
};

export const useOffline = create<OfflineState>(() => ({
  loaded: false, online: true, network: true, serverDown: false, wifi: true, phase: "idle", running: false, paused: false,
  message: null, lastSync: null, revision: null,
  settings: defaultSettings, subscriptions: [], items: {}, snapshot: {}, snapshotOrder: [], playlistIds: {},
  playlistTitles: {}, totals: { ...noTotals(), cacheBytes: 0 }, active: [],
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
// Resolved once: a native object per row made every finished file cost seconds on a big library.
const folderUri = (folder: () => Directory) => {
  let uri: string | undefined;
  return () => (uri ??= folder().uri.replace(/\/*$/, "/"));
};
const rootUri = folderUri(root), cacheUri = folderUri(cacheRoot);
const inRoot = (path: string) => rootUri() + fileName(path);
const inCache = (path: string) => cacheUri() + fileName(path);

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

const ledger = new Ledger();
/** Records whose state changed since the screens were last told. */
const changed = new Map<string, ItemOffline>();
let cacheBytes = 0;

/** Recounts one record after a change of its files. */
function touch(itemId: string) {
  ledger.recount(itemId);
  const { offline, copy } = itemState(ledger.ofItem(itemId), desired.get(itemId), holders.get(itemId) ?? 0);
  if (copy.audio || copy.video) local.set(itemId, copy); else local.delete(itemId);
  changed.set(itemId, offline);
  publishSoon();
}

/** Recounts everything: after a start, a sync or a change of subscriptions. */
function recountAll() {
  const { snapshot } = useOffline.getState();
  const items: Record<string, ItemOffline> = {};
  local.clear();
  for (const itemId of ledger.itemIds()) {
    ledger.recount(itemId);
    const { offline, copy } = itemState(ledger.ofItem(itemId), desired.get(itemId), holders.get(itemId) ?? 0);
    if (copy.audio || copy.video) local.set(itemId, copy);
    items[itemId] = offline;
  }
  for (const [itemId, count] of holders) {
    if (items[itemId]) continue;
    const item = snapshot[itemId];
    items[itemId] = { state: item && !item.playable ? "unavailable" : "queued", progress: 0, bytes: 0, holders: count };
  }
  changed.clear();
  useOffline.setState({ items });
  publish();
}

const PUBLISH_MS = 500;
let publishedAt = 0;
let publishTimer: ReturnType<typeof setTimeout> | undefined;

/** Screens hear about downloads at most twice a second, however small the files are. */
function publishSoon() {
  const wait = publishedAt + PUBLISH_MS - Date.now();
  if (wait <= 0) publish();
  else publishTimer ??= setTimeout(publish, wait);
}

function publish() {
  clearTimeout(publishTimer);
  publishTimer = undefined;
  publishedAt = Date.now();
  const fresh = Object.fromEntries(changed);
  changed.clear();
  const { totals } = ledger;
  useOffline.setState(state => ({
    items: Object.keys(fresh).length ? { ...state.items, ...fresh } : state.items,
    totals: { ...totals, cacheBytes },
    active: [...active.values()].map(({ row, title, written: bytes, total }) => ({ key: row.key, title, written: bytes, total })),
  }));
  const all = totals.bytes + totals.queuedBytes;
  reportDownloads(`Осталось ${totals.queued} ${plural(totals.queued, "файл", "файла", "файлов")} · ${formatBytes(totals.queuedBytes)}`,
    all ? (totals.bytes / all) * 100 : -1);
}

async function loadCache() {
  const rows = await (await db()).getAllAsync<{ file_key: string; item_id: string; path: string; bytes: number }>("SELECT * FROM cache_files");
  cached.clear();
  cacheBytes = 0;
  for (const row of rows) { cached.set(row.item_id, { key: row.file_key, path: inCache(row.path) }); cacheBytes += row.bytes; }
  publish();
}

function toRow(raw: any): FileRow {
  return { key: raw.key, itemId: raw.item_id, fileId: raw.file_id, role: raw.role, url: raw.url, bytes: raw.bytes, hash: raw.hash,
    path: inRoot(raw.path), state: raw.state, downloaded: raw.downloaded, error: raw.error, updatedAt: raw.updated_at };
}

// ---------------------------------------------------------------- what the subscriptions need

let desired = new Map<string, Wanted[]>();
let holders = new Map<string, number>();

function holdersByItem(): Map<string, number> {
  const { subscriptions, snapshotOrder, playlistIds } = useOffline.getState();
  const count = new Map<string, number>();
  const add = (id: string) => count.set(id, (count.get(id) ?? 0) + 1);
  for (const sub of subscriptions) {
    if (sub.kind === "all") snapshotOrder.forEach(add);
    else if (sub.kind === "playlist") (playlistIds[sub.target] ?? []).forEach(add);
    else add(sub.target);
  }
  return count;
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
  // «Скачать» is a wish to download now.
  if (userPaused) resumeDownloads();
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
  if (patch.allowCellular !== undefined) {
    if (!networkAllows()) stopActive();
    // The queue holds the process with the new network rule.
    if (queue) void holdDownloads(!settings.allowCellular);
    void runQueue();
  }
  if (patch.cacheLimit !== undefined) await trimCache();
}

// ---------------------------------------------------------------- reconcile: queue new files, drop unused ones

const reconcileLock = { running: Promise.resolve() };
function reconcile(): Promise<void> {
  reconcileLock.running = reconcileLock.running.then(doReconcile, doReconcile);
  return reconcileLock.running;
}

/** Placeholders for `count` rows of `width` values. */
const values = (count: number, width: number) => Array(count).fill(`(${Array(width).fill("?").join(", ")})`).join(", ");

async function doReconcile() {
  // The ledger is empty until then, and every file would look new.
  await load();
  desired = computeDesired();
  holders = holdersByItem();
  const database = await db();
  const wantedKeys = new Set<string>();
  const added: FileRow[] = [], requeued: string[] = [];
  const now = Date.now();
  await root().create({ intermediates: true, idempotent: true });
  for (const list of desired.values())
    for (const file of list) {
      wantedKeys.add(file.key);
      const row = ledger.rows.get(file.key);
      if (!row) {
        const fresh: FileRow = { ...file, state: "queued", downloaded: 0, error: null, updatedAt: now,
          path: inRoot(`${safe(file.key)}.${extension(file.mime, file.role, file.key.endsWith(":sound"))}`) };
        ledger.put(fresh);
        added.push(fresh);
        continue;
      }
      if (row.state !== "done" && row.url !== file.url) {
        row.url = file.url;
        await database.runAsync("UPDATE files SET url = ? WHERE key = ?", file.url, file.key);
        if (row.state !== "downloading") requeued.push(row.key);
      } else if ((row.state === "failed" && now - row.updatedAt > 60_000) || (row.state === "absent" && now - row.updatedAt > 86_400_000))
        requeued.push(row.key);
    }
  for (const part of chunks(added, 50))
    await database.runAsync(
      `INSERT OR REPLACE INTO files (key, item_id, file_id, role, url, bytes, hash, path, state, downloaded, updated_at) VALUES ${values(part.length, 11)}`,
      part.flatMap(r => [r.key, r.itemId, r.fileId, r.role, r.url, r.bytes, r.hash, r.path, r.state, 0, r.updatedAt]));
  for (const key of requeued) Object.assign(ledger.rows.get(key) ?? {}, { state: "queued", error: null });
  for (const part of chunks(requeued, 200))
    await database.runAsync(`UPDATE files SET state = 'queued', error = NULL WHERE key IN (${part.map(() => "?").join(", ")})`, part);
  await removeFiles([...ledger.rows.values()].filter(row => !wantedKeys.has(row.key) && !awaitsSuccessor(row)));
  recountAll();
}

/** A replaced file stays playable until its successor of the same role is on the phone (P04). */
function awaitsSuccessor(row: FileRow): boolean {
  const successor = desired.get(row.itemId)?.find(f => f.role === row.role);
  return !!successor && row.state === "done" && ledger.rows.get(successor.key)?.state !== "done";
}

async function removeFiles(rows: FileRow[]) {
  for (const row of rows) {
    const entry = active.get(row.key);
    if (entry) halt(entry);
    // A file that was never started has nothing on the disk.
    if (row.state === "done") discard(row.path);
    if (entry || row.downloaded) discard(`${row.path}.part`);
    ledger.remove(row.key);
    ledger.recount(row.itemId);
  }
  const database = await db();
  for (const part of chunks(rows, 200))
    await database.runAsync(`DELETE FROM files WHERE key IN (${part.map(() => "?").join(", ")})`, part.map(r => r.key));
}

function discard(path: string) {
  try { const file = new File(path); if (file.exists) file.delete(); } catch { /* already gone */ }
}

/** Removes every downloaded file and subscription; the listened cache is cleared separately. */
export async function removeAllDownloads() {
  await load();
  const database = await db();
  await database.runAsync("DELETE FROM subscriptions");
  await loadSubscriptions();
  await removeFiles([...ledger.rows.values()]);
  await reconcile();
}

// ---------------------------------------------------------------- download queue

type Active = { row: FileRow; title: string; written: number; total: number; task: DownloadTask | null;
  /** Bytes came in this attempt. */
  received: boolean;
  /** How much an earlier attempt had already brought. */
  before: number; stopped: boolean; paused: boolean };

/** Several at once: small files and covers mostly wait for the round trip, not for the bandwidth. */
const PARALLEL = 3;
/** A blip is retried soon, an outage every half a minute. */
const RETRY_MS = { first: 3_000, max: 30_000 };
const active = new Map<string, Active>();
let queue: Promise<void> | null = null;
/** Set when only the OS background task runs the queue. */
let queueDeadline: number | undefined;
/** After a dropped connection no new file starts until this time. */
let holdUntil = 0;
/** Pauses in a row without a finished file between them. */
let outages = 0;
let wakeQueue: () => void = () => {};
/** The owner pressed «Приостановить»: nothing resumes until «Продолжить», also after a restart. */
let userPaused = false;
function setPaused(paused: boolean) {
  userPaused = paused;
  useOffline.setState({ paused });
}

/** Large files (media, app updates) go over Wi‑Fi, or any network when the owner allowed cellular. */
export function downloadNetworkAllowed(): boolean {
  const { network, wifi, settings } = useOffline.getState();
  return network && (wifi || settings.allowCellular);
}

function networkAllows(): boolean {
  const { online, wifi, settings } = useOffline.getState();
  return online && (wifi || settings.allowCellular);
}

/** Several transfers drop at once: that is one pause. */
function holdQueue() {
  if (Date.now() < holdUntil) return;
  holdUntil = Date.now() + Math.min(RETRY_MS.max, RETRY_MS.first * 2 ** outages++);
}

/** Stops a transfer; the received part stays on the disk and the file goes back to the queue. */
function halt(entry: Active) {
  entry.stopped = true;
  pauseTask(entry);
}

/** A pause that comes before the native transfer began is lost, so the first bytes repeat it. */
function pauseTask(entry: Active) {
  if (entry.paused || entry.task?.state !== "active") return;
  entry.paused = entry.received;
  entry.task.pause();
}

const nextRow = () => ledger.next(active);

function stopActive() {
  for (const entry of active.values()) halt(entry);
  wakeQueue();
}

/**
 * Downloads queued files, a few at a time. With a deadline (the OS background task) it returns by then:
 * a running queue is waited for, a new one stops its files at the deadline.
 */
export function runQueue(deadline?: number): Promise<void> {
  if (!useAuth.getState().token || userPaused || !loaded) return Promise.resolve();
  if (queue) {
    if (!deadline) {
      queueDeadline = undefined;
      // The first try may have come from a hidden app, which the system refuses.
      if (networkAllows()) void holdDownloads(!useOffline.getState().settings.allowCellular);
    }
    holdUntil = 0;
    wakeQueue();
  } else {
    queueDeadline = deadline;
    queue = drainQueue().finally(() => { queue = null; useOffline.setState({ running: false }); });
  }
  if (!deadline) return queue;
  return Promise.race([queue, new Promise<void>(resolve => setTimeout(resolve, Math.max(0, deadline - Date.now())))]);
}

const expired = () => queueDeadline !== undefined && Date.now() >= queueDeadline;

async function drainQueue() {
  const running = new Set<Promise<void>>();
  let full = false;
  holdUntil = 0;
  if (!nextRow()) return finishQueue(full);
  const mayRun = () => !userPaused && !full && !expired() && !!useAuth.getState().token && networkAllows();
  if (mayRun() && queueDeadline === undefined) void holdDownloads(!useOffline.getState().settings.allowCellular);
  for (;;) {
    const allowed = mayRun();
    if (allowed) useOffline.setState(s => ({ running: true, message: null, phase: s.phase === "library" || s.phase === "playlists" ? s.phase : "idle" }));
    else for (const entry of active.values()) if (!full && !entry.stopped) halt(entry);
    while (allowed && Date.now() >= holdUntil && running.size < PARALLEL) {
      const row = nextRow();
      if (!row) break;
      if (!fits(row)) { full = true; await fail(row, "Недостаточно места на телефоне"); break; }
      const work: Promise<void> = download(row)
        .catch(holdQueue)
        .finally(() => running.delete(work));
      running.add(work);
    }
    if (!running.size && (!mayRun() || !nextRow())) break;
    // Until a file ends, the pause after a dropped connection is over, the deadline comes or someone calls.
    const now = Date.now();
    const until = Math.min(holdUntil > now ? holdUntil : Infinity, queueDeadline !== undefined && queueDeadline > now ? queueDeadline : Infinity);
    const woken = new Promise<void>(resolve => { wakeQueue = resolve; });
    const timer = Number.isFinite(until) ? setTimeout(() => wakeQueue(), until - now) : undefined;
    await Promise.race([...running, woken]);
    clearTimeout(timer);
  }
  finishQueue(full);
}

function finishQueue(full: boolean) {
  useOffline.setState({ running: false });
  const { online, network } = useOffline.getState();
  const left = !!nextRow();
  if (full) useOffline.setState({ phase: "error", message: "Недостаточно места на телефоне: скачивание остановлено" });
  else if (left && !userPaused && !networkAllows()) useOffline.setState({ phase: online ? "waiting-wifi" : "offline" });
  else if (useOffline.getState().phase === "waiting-wifi") useOffline.setState({ phase: "idle" });
  // Files are left and only the network or the server is missing: hold on for a while.
  if (left && !full && !userPaused && useAuth.getState().token && !useAuth.getState().expired && (!network || !networkAllows())) idleDownloads();
  else if (queueDeadline === undefined) releaseDownloads();
  publish();
}

function fits(row: FileRow): boolean {
  if (!row.bytes) return true;
  const coming = [...active.values()].reduce((sum, entry) => sum + Math.max(0, entry.total - entry.written), 0);
  return row.bytes - row.downloaded + coming <= freeSpace() - 200 * 1024 ** 2;
}

/** «Приостановить»: stops the current file and keeps the queue until «Продолжить». */
export function pauseDownloads() {
  setPaused(true);
  void setKv("paused", true);
  stopActive();
  if (!queue) releaseDownloads();
}

/** «Продолжить скачивание». */
export function resumeDownloads() {
  setPaused(false);
  void setKv("paused", false);
  void runQueue();
}

/** Records a new state of a file in memory and in SQLite. */
async function mark(row: FileRow, patch: Partial<Pick<FileRow, "state" | "downloaded" | "bytes" | "error">>) {
  // Removed meanwhile: nothing to record.
  if (ledger.rows.get(row.key) !== row) return;
  Object.assign(row, patch, { updatedAt: Date.now() });
  touch(row.itemId);
  await (await db()).runAsync("UPDATE files SET state = ?, downloaded = ?, bytes = ?, error = ?, updated_at = ? WHERE key = ?",
    row.state, row.downloaded, row.bytes, row.error, row.updatedAt, row.key);
}

/** `downloaded` stays: the received part is on the disk and counts for a retry and for the removal. */
const fail = (row: FileRow, error: string) => {
  row.first = false;
  return mark(row, { state: "failed", error });
};
/** After an interruption: how much is on the disk, and whether the file can go on from there. */
function keepPart(row: FileRow, part: File): number {
  const size = part.exists ? part.size ?? 0 : 0;
  row.first = Platform.OS === "android" ? resumable(row, size) : resumeData.has(row.key);
  return Math.max(1, size);
}

/** Failures of a file in a row: the third refusal of the server or the tenth lost connection marks it failed. */
const failuresOf = new Map<string, number>();
/** iOS continues a file by its own data and only while the app lives. */
const resumeData = new Map<string, string>();

async function download(row: FileRow): Promise<void> {
  const entry: Active = { row, title: useOffline.getState().snapshot[row.itemId]?.title ?? row.itemId, written: row.downloaded,
    total: row.bytes ?? 0, task: null, received: false, before: row.downloaded, stopped: false, paused: false };
  active.set(row.key, entry);
  const part = new File(`${row.path}.part`);
  try {
    // `downloaded` tells a later start that a part may be on the disk.
    await mark(row, { state: "downloading", downloaded: Math.max(1, row.downloaded), error: null });
    const file = await transfer(entry, part);
    const kept = ledger.rows.get(row.key) === row;
    if (!file) {
      if (!kept) return discard(part.uri);
      return void (await mark(row, { state: "queued", downloaded: keepPart(row, part) }));
    }
    if (!kept) return discard(file.uri);
    const size = file.size ?? 0;
    discard(row.path);
    await file.move(new File(row.path));
    failuresOf.delete(row.key);
    outages = 0;
    await mark(row, { state: "done", downloaded: size, bytes: row.bytes ?? size });
    // The download was removed while the file was coming: do not leave an orphan behind.
    if (ledger.rows.get(row.key) !== row) return discard(row.path);
    await removeFiles(ledger.ofItem(row.itemId).filter(old => !desired.get(row.itemId)?.some(f => f.key === old.key) && !awaitsSuccessor(old)));
    touch(row.itemId);
  } catch (error) {
    await failed(entry, part, error);
  } finally {
    if (active.get(row.key) === entry) active.delete(row.key);
    entry.task?.release();
    publishSoon();
  }
}

/** Downloads one file or its rest; null when it was stopped. */
async function transfer(entry: Active, part: File): Promise<File | null> {
  const { row } = entry;
  const url = absoluteUrl(row.url);
  const options = {
    headers: authHeaders(),
    // iOS goes on with a background session without asking us, over any network: only when cellular is allowed.
    sessionType: useOffline.getState().settings.allowCellular ? "background" as const : "foreground" as const,
    onProgress: ({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) => {
      entry.received = true;
      entry.written = bytesWritten;
      if (totalBytes > 0) entry.total = totalBytes;
      if (entry.stopped) pauseTask(entry);
      if (ledger.rows.get(row.key) !== row) return;
      row.downloaded = bytesWritten;
      touch(row.itemId);
    },
  };
  // Without a hash there is nothing to check the joined file with: it is downloaded again.
  const size = row.hash && part.exists ? part.size ?? 0 : 0;
  const offset = Platform.OS === "android" ? resumeOffset(size, row.bytes) : null;
  const saved = offset !== null ? String(offset) : resumeData.get(row.key);
  resumeData.delete(row.key);
  if (saved) entry.task = DownloadTask.fromSavable({ url, fileUri: part.uri, isDirectory: false, resumeData: saved }, options);
  else {
    if (part.exists) part.delete();
    entry.task = new DownloadTask(url, part, options);
  }
  if (entry.stopped) return null;
  const file = saved ? await entry.task.resumeAsync() : await entry.task.downloadAsync();
  if (!file) {
    const { resumeData: data } = entry.task.savable();
    if (Platform.OS === "ios" && data) resumeData.set(row.key, data);
    return null;
  }
  const got = file.size ?? 0;
  if (row.bytes && row.role !== "artwork" && got !== row.bytes) throw new Error(`Размер файла не совпал: ${got} вместо ${row.bytes}`);
  // The sound must be the owner's file byte for byte, also when it came in two pieces.
  if (offset !== null && row.hash) {
    const hash = await fileSha256(file.uri);
    if (hash && hash !== row.hash) throw new Error("Файл не совпал с оригиналом после докачки");
  }
  return file;
}

async function failed(entry: Active, part: File, error: unknown) {
  const { row } = entry;
  const message = error instanceof Error ? error.message : String(error);
  const status = message.startsWith("Размер файла") ? undefined : /\b([45]\d\d)\b/.exec(message)?.[1];
  // 416: the part does not fit the server's file. 404: the file is gone, its part is useless.
  const damaged = message.startsWith("Размер файла") || message.startsWith("Файл не совпал") || status === "416";
  if (damaged || status === "404" || row.role === "artwork") { discard(part.uri); row.downloaded = 0; }
  if (ledger.rows.get(row.key) !== row) return discard(part.uri);
  // A record may simply have no artwork: that is not a failed download.
  if (row.role === "artwork" && status === "404") return mark(row, { state: "absent", downloaded: 0, error: null });
  const failures = damaged || stalled(entry) ? (failuresOf.get(row.key) ?? 0) + 1 : 0;
  // 401: the header went stale — renew and go on; a refused renewal marks the sign-in.
  const renewed = status === "401" && (await refreshTokens());
  const again = entry.stopped || (!status && !damaged ? failures < 10 : failures < 3 && (damaged || status === "401" || status!.startsWith("5")));
  if (!again) {
    failuresOf.delete(row.key);
    return fail(row, status === "404" ? "Файл больше не доступен на сервере" : message);
  }
  if (!entry.stopped) failuresOf.set(row.key, failures);
  // The connection dropped: wait for the network instead of failing every queued file.
  if (!entry.stopped && !renewed && !damaged) holdQueue();
  const downloaded = damaged ? 0 : keepPart(row, part);
  // One refused connection is a blip; after several others get their turn.
  if (failures >= 3) row.first = false;
  await mark(row, { state: "queued", downloaded, error: null });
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
  await loadCache();
}

export async function clearCache() {
  const database = await db();
  for (const row of await database.getAllAsync<{ path: string }>("SELECT path FROM cache_files")) {
    try { new File(inCache(row.path)).delete(); } catch { /* ignore */ }
  }
  await database.runAsync("DELETE FROM cache_files");
  await loadCache();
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
  syncing ??= doSync(reason, deadline).finally(() => { syncing = null; });
  if (!(await syncing)) return;
  // Only the OS background task waits for the files.
  const files = runQueue(deadline);
  if (deadline) await files;
}

/** Metadata only: snapshot, playlists, reconcile. Downloads run in the queue afterwards. */
async function doSync(_reason: string, deadline?: number): Promise<boolean> {
  if (!useAuth.getState().token || useAuth.getState().expired) return false;
  if (!useOffline.getState().network) { useOffline.setState({ phase: "offline" }); return false; }
  try {
    await load();
    useOffline.setState({ phase: "library", message: null });
    const library = await api<OfflineLibrary>("/offline/library");
    if (useOffline.getState().serverDown) setServerDown(false);
    await storeSnapshot(library);
    useOffline.setState({ phase: "playlists" });
    await syncPlaylists();
    await setKv("lastSync", Date.now());
    useOffline.setState({ lastSync: Date.now(), revision: library.revision });
    await reconcile();
    useOffline.setState({ phase: "idle" });
    // The files do not wait for the hooks: they refresh every open screen over the network.
    if (!deadline) void runQueue();
    for (const hook of syncHooks) await hook().catch(() => undefined);
  } catch (error) {
    const status = (error as { status?: number }).status;
    if ((isNetworkError(error) || (status && status >= 502 && status <= 504)) && useOffline.getState().network) { setServerDown(true); return false; }
    // The server answered, if only with an error.
    if (status && useOffline.getState().serverDown) setServerDown(false);
    useOffline.setState({ phase: isOnline() ? "error" : "offline", message: error instanceof Error ? error.message : String(error) });
    // What is queued already does not depend on the list.
    if (!deadline && isOnline()) void runQueue();
    return false;
  }
  return true;
}

let storedRevision: string | null = null;

async function storeSnapshot(library: OfflineLibrary) {
  // The revision counts one account's changes; once a day the snapshot is stored anyway.
  const revision = `${useAuth.getState().user?.id}:${library.revision}:${new Date().toISOString().slice(0, 10)}`;
  if (revision === storedRevision) return;
  const database = await db();
  await database.withTransactionAsync(async () => {
    await database.runAsync("DELETE FROM offline_items");
    let position = 0;
    for (const part of chunks(library.items, 100))
      await database.runAsync(`INSERT INTO offline_items (id, json, position) VALUES ${values(part.length, 3)}`,
        part.flatMap(item => [item.id, JSON.stringify(item), position++]));
    await setKv("snapshotRevision", revision);
  });
  storedRevision = revision;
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
  storedRevision = rows.length ? await getKv<string | null>("snapshotRevision", null) : null;
  // Interrupted downloads continue.
  const rowsNow = (await database.getAllAsync<any>("SELECT * FROM files")).map(toRow);
  for (const row of rowsNow) {
    if (row.state === "downloading") {
      // The process was killed: how much came is known only from the disk.
      row.state = "queued";
      const part = new File(`${row.path}.part`);
      row.downloaded = Math.max(1, part.exists ? part.size ?? 0 : 0);
      await database.runAsync("UPDATE files SET state = 'queued', downloaded = ? WHERE key = ?", row.downloaded, row.key);
    }
    if (row.state === "queued") row.first = Platform.OS === "android" && resumable(row, row.downloaded);
  }
  ledger.load(rowsNow);
  desired = computeDesired();
  holders = holdersByItem();
  recountAll();
  await loadCache();
  setPaused(await getKv("paused", false));
  if (takePauseRequest()) pauseDownloads();
  useOffline.setState({ loaded: true });
}

let loaded = false;
let loading: Promise<void> | null = null;
/** Once per process: the screens, the background task and the download job may all start first. */
const load = () => (loading ??= loadAll().then(() => { loaded = true; }).catch(error => { loading = null; throw error; }));

function applyNet(state: NetInfoState, kick = true) {
  const network = state.isConnected !== false && state.isInternetReachable !== false;
  const wifi = state.type === "wifi" || state.type === "ethernet";
  const { network: was, serverDown } = useOffline.getState();
  const online = network && !serverDown && !useAuth.getState().expired;
  useOffline.setState({ network, online, wifi, ...(online ? {} : { phase: "offline" as const }) });
  if (queue && !networkAllows()) stopActive();
  if (!kick) return;
  // The queue does not wait for the library.
  if (online) void runQueue();
  if (network && (!was || serverDown)) void sync("network");
}

const UNREACHABLE_MS = 6_000;
let unreachable: ReturnType<typeof setTimeout> | undefined;
/**
 * The system now and then calls a working Wi‑Fi «without internet» for a moment. That alone does not stop the
 * downloads at once: a real loss drops the transfers by itself.
 */
function onNet(state: NetInfoState) {
  clearTimeout(unreachable);
  if (!loaded) return;
  // On another network the files may be forbidden: that applies at once.
  const allowed = state.type === "wifi" || state.type === "ethernet" || useOffline.getState().settings.allowCellular;
  if (allowed && state.isConnected !== false && state.isInternetReachable === false && useOffline.getState().network)
    unreachable = setTimeout(() => applyNet(state), UNREACHABLE_MS);
  else applyNet(state);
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

let started = false;

/** Loads the local state and starts syncing; the queue then lives as long as the process, with or without screens. */
export function startOffline(): () => void {
  if (!started) {
    started = true;
    void import("./background").then(m => m.registerBackgroundSync()).catch(() => undefined);
    void load().then(async () => { applyNet(await NetInfo.fetch(), false);
      // The queue does not wait for the library: the owner may lock the phone right away.
      void runQueue();
      void sync("start");
    });
    NetInfo.addEventListener(onNet);
    AppState.addEventListener("change", state => { if (state === "active") { void runQueue(); void sync("foreground"); } });
    onDownloadsPaused(pauseDownloads);
    // A revoked sign-in is listening-only until the owner signs in again.
    useAuth.subscribe((state, previous) => {
      const signedIn = !!state.token && !previous.token;
      if (state.expired === previous.expired && !signedIn) return;
      const { network, serverDown } = useOffline.getState();
      useOffline.setState({ online: network && !serverDown && !state.expired, ...(state.expired ? { phase: "offline" as const } : {}) });
      if (state.expired) stopActive();
      else if (state.token) void sync("signin");
    });
    void import("@/lib/query").then(m => m.onServerUnreachable(() => { if (!useOffline.getState().serverDown) void sync("unreachable"); }));
  }
  // Renewed tokens run this too: only a sign-out stops the downloads.
  return () => { if (!useAuth.getState().token) { stopActive(); if (!queue) releaseDownloads(); } };
}

/**
 * JS side of the Android download job: runs while the job holds the process and keeps timers going.
 * After the system restarted a killed process it brings the queue up without a screen.
 */
export async function downloadTask(): Promise<void> {
  const released = downloadsReleased();
  // Lets the job go if nothing below starts the queue; a running queue holds it again.
  idleDownloads();
  try {
    if (!useAuth.getState().ready) await restoreSession();
    if (!useAuth.getState().token) return releaseDownloads();
    const first = !started;
    startOffline();
    await load();
    if (userPaused || useAuth.getState().expired) return releaseDownloads();
    if (!first) { void runQueue(); void sync("job"); }
  } catch {
    return releaseDownloads();
  }
  await released;
}

/** One-shot work for the OS background task: load, sync metadata and download for a limited time. */
export async function backgroundSync(budgetMs = 25_000) {
  await load();
  // The task has a time budget: the queue starts from sync with its deadline, not from the network event.
  applyNet(await NetInfo.fetch(), false);
  await sync("background", Date.now() + budgetMs);
}
