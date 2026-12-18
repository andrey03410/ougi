import { api } from "@/lib/api";
import { db } from "@/lib/offline/db";
import { isOnline, onSync } from "@/lib/offline";
import type { PlayEntry } from "./index";

type Attempt = {
  id: string; ownerId: string; itemId: string; playlistId?: string; trigger: "manual" | "advance" | "repeat";
  startedAt: number; duration?: number; listened: number; ranges: [number, number][]; seeks: number;
  lastPosition: number | null; lastTick: number | null; lastCheckpoint: number;
};

let current: Attempt | null = null;

function covered(ranges: [number, number][]) {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let total = 0, end = -Infinity;
  for (const [a, b] of sorted) {
    if (b <= end) continue;
    total += b - Math.max(a, end);
    end = b;
  }
  return total;
}

function snapshot(attempt: Attempt, reason: "playing" | "ended" | "manual" | "error" | "interrupted") {
  return {
    id: attempt.id, ownerId: attempt.ownerId, itemId: attempt.itemId,
    ...(attempt.playlistId ? { playlistId: attempt.playlistId } : {}),
    endedAt: new Date().toISOString(), trigger: attempt.trigger, reason,
    listened: Math.round(attempt.listened * 1000) / 1000, covered: Math.round(covered(attempt.ranges) * 1000) / 1000,
    ...(attempt.duration && attempt.duration > 0 ? { duration: attempt.duration } : {}), seeks: attempt.seeks,
  };
}

async function send(body: object & { id: string }) {
  if (isOnline()) {
    try {
      await api("/history/attempts", "POST", body);
      return;
    } catch (error) {
      if ((error as { status?: number }).status && (error as { status: number }).status < 500) return;
    }
  }
  // Without network the listen is kept and sent later; later snapshots of one attempt replace earlier ones.
  await (await db()).runAsync("INSERT OR REPLACE INTO history_queue (id, json, created_at) VALUES (?, ?, ?)", body.id, JSON.stringify(body), Date.now());
}

export async function flushHistory() {
  const database = await db();
  const rows = await database.getAllAsync<{ id: string; json: string }>("SELECT id, json FROM history_queue ORDER BY created_at");
  for (const row of rows) {
    try {
      await api("/history/attempts", "POST", JSON.parse(row.json));
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (!status || status >= 500) return;
    }
    await database.runAsync("DELETE FROM history_queue WHERE id = ?", row.id);
  }
}
onSync(flushHistory);

export const recordListening = {
  start(entry: PlayEntry, playlistId: string | null, trigger: Attempt["trigger"], ownerId?: string) {
    if (current) this.end("manual");
    if (!ownerId) return;
    const startedAt = Date.now();
    const uuid = globalThis.crypto?.randomUUID?.() ?? "00000000-0000-4000-8000-000000000000".replace(/0/g, () => Math.floor(Math.random() * 16).toString(16));
    current = { id: `${startedAt}.${uuid}`, ownerId, itemId: entry.id, ...(playlistId ? { playlistId } : {}), trigger, startedAt,
      duration: entry.duration ?? undefined, listened: 0, ranges: [], seeks: 0, lastPosition: null, lastTick: null, lastCheckpoint: startedAt };
  },
  progress(position: number, playing: boolean) {
    const attempt = current;
    if (!attempt) return;
    const now = Date.now();
    if (playing && attempt.lastTick !== null && attempt.lastPosition !== null) {
      const wall = (now - attempt.lastTick) / 1000;
      const moved = position - attempt.lastPosition;
      if (moved > 0 && moved <= wall * 2 + 1) {
        attempt.listened += moved;
        attempt.ranges.push([attempt.lastPosition, position]);
      }
    }
    attempt.lastTick = playing ? now : null;
    attempt.lastPosition = position;
    if (now - attempt.lastCheckpoint > 30_000 && attempt.listened > 0) {
      attempt.lastCheckpoint = now;
      void send(snapshot(attempt, "playing"));
    }
  },
  seek() {
    if (current) { current.seeks++; current.lastPosition = null; }
  },
  end(reason: "ended" | "manual" | "error" | "interrupted") {
    const attempt = current;
    current = null;
    if (!attempt || attempt.listened < 1) return;
    void send(snapshot(attempt, reason));
  },
};
