import type { Wanted } from "./plan";
import type { FileRow, LocalCopy } from "./types";

// Bookkeeping of downloaded files in memory; SQLite only records the changes.
// Pure: no native modules, unit-tested. A finished file touches its own record only.

export type ItemOffline = {
  /** none: not subscribed; queued/downloading: in progress; done: every needed file is local; failed: last attempt failed. */
  state: "none" | "queued" | "downloading" | "done" | "failed" | "unavailable";
  progress: number;
  bytes: number;
  /** Subscriptions that hold this record. */
  holders: number;
};

export type FileTotals = { bytes: number; files: number; queued: number; queuedBytes: number; failed: number };
export const noTotals = (): FileTotals => ({ bytes: 0, files: 0, queued: 0, queuedBytes: 0, failed: 0 });

const ROLE_ORDER = { audio: 0, artwork: 1, video: 2 } as const;

export class Ledger {
  readonly rows = new Map<string, FileRow>();
  private readonly byItem = new Map<string, Map<string, FileRow>>();
  private readonly sums = new Map<string, FileTotals>();
  readonly totals = noTotals();

  load(rows: FileRow[]) {
    this.rows.clear();
    this.byItem.clear();
    this.sums.clear();
    Object.assign(this.totals, noTotals());
    for (const row of rows) this.put(row);
    for (const id of this.byItem.keys()) this.recount(id);
  }

  /** Adds or replaces a row; call `recount` for its record when done. */
  put(row: FileRow) {
    this.rows.set(row.key, row);
    let list = this.byItem.get(row.itemId);
    if (!list) this.byItem.set(row.itemId, (list = new Map()));
    list.set(row.key, row);
  }

  remove(key: string) {
    const row = this.rows.get(key);
    if (!row) return;
    this.rows.delete(key);
    const list = this.byItem.get(row.itemId);
    list?.delete(key);
    if (!list?.size) this.byItem.delete(row.itemId);
  }

  ofItem(itemId: string): FileRow[] {
    return [...(this.byItem.get(itemId)?.values() ?? [])];
  }

  itemIds(): IterableIterator<string> {
    return this.byItem.keys();
  }

  /** Brings the totals in line with the rows of one record. */
  recount(itemId: string) {
    const before = this.sums.get(itemId) ?? noTotals();
    const after = totalsOf(this.ofItem(itemId));
    for (const field of Object.keys(after) as (keyof FileTotals)[]) this.totals[field] += after[field] - before[field];
    if (this.byItem.has(itemId)) this.sums.set(itemId, after);
    else this.sums.delete(itemId);
  }

  /**
   * The next file to download: sound first, then covers, then video. Within a role an interrupted file is finished
   * before a new one is started; files that just failed go last. `busy` keys are still being written.
   */
  next(busy?: { has(key: string): boolean }): FileRow | null {
    let best: FileRow | null = null;
    for (const row of this.rows.values()) {
      if (row.state !== "queued" || busy?.has(row.key)) continue;
      if (!best || before(row, best)) best = row;
    }
    return best;
  }
}

function before(a: FileRow, b: FileRow): boolean {
  if (a.role !== b.role) return ROLE_ORDER[a.role] < ROLE_ORDER[b.role];
  return !!a.first !== !!b.first ? !!a.first : a.updatedAt < b.updatedAt;
}

function totalsOf(rows: FileRow[]): FileTotals {
  const sum = noTotals();
  for (const row of rows) {
    if (row.state === "done") { sum.bytes += row.bytes ?? row.downloaded; sum.files++; }
    else if (row.state === "failed") sum.failed++;
    else if (row.state !== "absent") { sum.queued++; sum.queuedBytes += Math.max(0, (row.bytes ?? 0) - row.downloaded); }
  }
  return sum;
}

/** What one record has on the phone, for the player and for the screens. */
export function itemState(rows: FileRow[], wanted: Wanted[] | undefined, holders: number): { offline: ItemOffline; copy: LocalCopy } {
  const copy: LocalCopy = { complete: false };
  for (const row of rows) {
    if (row.state !== "done") continue;
    if (row.role === "audio" && !copy.audio) {
      copy.audio = row.path;
      // A video record downloaded with video: its one file is both the sound and the picture.
      if (!row.key.endsWith(":sound") && row.path.endsWith(".mp4")) copy.video ??= row.path;
    }
    if (row.role === "video" && !copy.video) copy.video = row.path;
    if (row.role === "artwork" && !copy.artwork) copy.artwork = row.path;
  }
  const byKey = new Map(rows.map(row => [row.key, row]));
  const needed: { key: string; bytes: number | null }[] = (wanted ?? rows).filter(f => f.role !== "artwork");
  copy.complete = !!copy.audio && needed.every(f => byKey.get(f.key)?.state === "done");
  let total = 0, have = 0;
  for (const file of needed) {
    const row = byKey.get(file.key);
    total += file.bytes ?? 0;
    have += row?.state === "done" ? (file.bytes ?? 0) : row?.downloaded ?? 0;
  }
  const failed = needed.some(f => byKey.get(f.key)?.state === "failed");
  const active = rows.some(row => row.state === "downloading");
  return {
    copy,
    offline: {
      state: copy.complete ? "done" : active ? "downloading" : failed ? "failed" : "queued",
      progress: copy.complete ? 1 : total ? Math.min(1, have / total) : 0,
      bytes: rows.reduce((sum, row) => sum + (row.state === "done" ? row.bytes ?? row.downloaded : 0), 0),
      holders,
    },
  };
}

/** The tail of an interrupted file may not have reached the disk: it is downloaded again. */
const RESUME_MARGIN = 1024 ** 2;

/** Where to continue an interrupted file of `size` bytes; null means from the start. */
export function resumeOffset(size: number, expected: number | null): number | null {
  if (expected !== null && size > expected) return null;
  return size > RESUME_MARGIN ? size - RESUME_MARGIN : null;
}

/** Whether an interrupted file goes on from its part. Without a hash the joined file cannot be checked. */
export function resumable(row: Pick<FileRow, "hash" | "bytes">, size: number): boolean {
  return !!row.hash && resumeOffset(size, row.bytes) !== null;
}

/**
 * Whether a dropped transfer counts as a failure of the file. One that moved the file on does not: it continues from
 * there. A file cut at the same place every time does, or it would hold the queue for ever.
 */
export function stalled(attempt: { received: boolean; written: number; before: number }): boolean {
  return !attempt.received || attempt.written <= attempt.before;
}

export function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < list.length; at += size) out.push(list.slice(at, at + size));
  return out;
}
