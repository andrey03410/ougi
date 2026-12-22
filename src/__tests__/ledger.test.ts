import { describe, expect, it } from "@jest/globals";
import { chunks, itemState, Ledger, resumable, resumeOffset, stalled } from "@/lib/offline/ledger";
import type { FileRow } from "@/lib/offline/types";

const row = (key: string, patch: Partial<FileRow> = {}): FileRow => ({
  key, itemId: key.split("/")[0]!, fileId: key, role: "audio", url: `/files/${key}`, bytes: 100, hash: "h", path: `file:///o/${key}.flac`,
  state: "queued", downloaded: 0, error: null, updatedAt: 1, ...patch,
});

describe("Ledger", () => {
  it("keeps the totals equal to a full count while files finish one by one", () => {
    const rows = Array.from({ length: 50 }, (_, i) => row(`i${i}/a`, { bytes: 100 + i }));
    const ledger = new Ledger();
    ledger.load(rows);
    expect(ledger.totals).toEqual({ bytes: 0, files: 0, queued: 50, queuedBytes: 5000 + 1225, failed: 0 });
    for (const key of ["i3/a", "i7/a"]) {
      ledger.rows.get(key)!.state = "done";
      ledger.recount(ledger.rows.get(key)!.itemId);
    }
    ledger.rows.get("i9/a")!.state = "failed";
    ledger.recount("i9");
    ledger.remove("i11/a");
    ledger.recount("i11");
    const full = new Ledger();
    full.load([...ledger.rows.values()]);
    expect(ledger.totals).toEqual(full.totals);
    expect(ledger.totals).toMatchObject({ files: 2, queued: 46, failed: 1, bytes: 210 });
  });

  it("does not count covers the server does not have", () => {
    const ledger = new Ledger();
    ledger.load([row("i/c", { role: "artwork", state: "absent", bytes: null })]);
    expect(ledger.totals.queued).toBe(0);
  });

  it("takes sound first, then covers, then video, and retried files last", () => {
    const ledger = new Ledger();
    ledger.load([
      row("a/v", { role: "video", updatedAt: 0 }), row("a/c", { role: "artwork", updatedAt: 0 }),
      row("a/retried", { updatedAt: 9 }), row("b/s", { updatedAt: 2 }), row("c/busy", { state: "downloading", updatedAt: 0 }),
    ]);
    const order: string[] = [];
    for (let next = ledger.next(); next; next = ledger.next()) { order.push(next.key); next.state = "done"; }
    expect(order).toEqual(["b/s", "a/retried", "a/c", "a/v"]);
  });

  it("finishes interrupted files before it starts new ones, but not one that has just failed", () => {
    const ledger = new Ledger();
    ledger.load([
      row("new/s", { updatedAt: 1 }), row("part/s", { updatedAt: 9, downloaded: 50, first: true }), row("part2/s", { updatedAt: 10, downloaded: 2, first: true }),
      row("failed/s", { updatedAt: 8, downloaded: 90 }), row("v/v", { role: "video", updatedAt: 0, first: true }),
    ]);
    const order: string[] = [];
    for (let next = ledger.next(); next; next = ledger.next()) { order.push(next.key); next.state = "done"; }
    expect(order).toEqual(["part/s", "part2/s", "new/s", "failed/s", "v/v"]);
  });
});

describe("interrupted files", () => {
  it("go on only from a checkable part that is large enough", () => {
    const MB = 1024 ** 2;
    expect(resumable({ hash: "h", bytes: 10 * MB }, 5 * MB)).toBe(true);
    expect(resumable({ hash: "h", bytes: 10 * MB }, MB / 2)).toBe(false);
    expect(resumable({ hash: "h", bytes: 10 * MB }, 11 * MB)).toBe(false);
    expect(resumable({ hash: null, bytes: 10 * MB }, 5 * MB)).toBe(false);
  });

  it("a drop is a failure of the file unless it moved the file on", () => {
    expect(stalled({ received: false, written: 0, before: 0 })).toBe(true);
    expect(stalled({ received: true, written: 500, before: 0 })).toBe(false);
    expect(stalled({ received: true, written: 900, before: 500 })).toBe(false);
    expect(stalled({ received: true, written: 500, before: 500 })).toBe(true);
  });
});

describe("Ledger.next", () => {
  it("does not hand out a file whose previous transfer has not ended yet", () => {
    const ledger = new Ledger();
    ledger.load([row("a/a")]);
    expect(ledger.next(new Set(["a/a"]))).toBeNull();
    expect(ledger.next(new Set())?.key).toBe("a/a");
  });
});

describe("itemState", () => {
  const wanted = [
    { key: "i/a", itemId: "i", fileId: "a", role: "audio" as const, url: "", bytes: 100, hash: null },
    { key: "i/v", itemId: "i", fileId: "v", role: "video" as const, url: "", bytes: 300, hash: null },
    { key: "i/c", itemId: "i", fileId: "c", role: "artwork" as const, url: "", bytes: null, hash: null },
  ];

  it("is done without the cover, but not without the video", () => {
    const audio = row("i/a", { state: "done" }), video = row("i/v", { role: "video", bytes: 300 });
    expect(itemState([audio, video], wanted, 1).offline).toMatchObject({ state: "queued", progress: 0.25, bytes: 100 });
    video.state = "done";
    const { offline, copy } = itemState([audio, video], wanted, 1);
    expect(offline).toMatchObject({ state: "done", progress: 1, bytes: 400 });
    expect(copy).toMatchObject({ audio: audio.path, video: video.path, complete: true });
  });

  it("keeps a replaced file playable until its successor is on the phone", () => {
    const old = row("i/old", { state: "done" }), next = row("i/a", { state: "downloading", downloaded: 50 });
    const { offline, copy } = itemState([old, next], [wanted[0]!], 1);
    expect(copy.audio).toBe(old.path);
    expect(offline).toMatchObject({ state: "downloading", progress: 0.5 });
  });

  it("treats an mp4 as both sound and picture, a sound view as sound only", () => {
    const mp4 = row("i/a", { state: "done", path: "file:///o/x.mp4" });
    expect(itemState([mp4], undefined, 1).copy.video).toBe(mp4.path);
    const sound = row("i/a:sound", { state: "done", path: "file:///o/x.mp4" });
    expect(itemState([sound], undefined, 1).copy.video).toBeUndefined();
  });
});

describe("resumeOffset", () => {
  const MiB = 1024 ** 2;
  it("continues before the last mebibyte and never past the file", () => {
    expect(resumeOffset(5 * MiB, 20 * MiB)).toBe(4 * MiB);
    expect(resumeOffset(20 * MiB, 20 * MiB)).toBe(19 * MiB);
    expect(resumeOffset(5 * MiB, null)).toBe(4 * MiB);
    expect(resumeOffset(MiB, 20 * MiB)).toBeNull();
    expect(resumeOffset(21 * MiB, 20 * MiB)).toBeNull();
  });
});

describe("chunks", () => {
  it("splits without losing elements", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 2)).toEqual([]);
  });
});
