import { AppState } from "react-native";
import {
  askNotifications, onBackgroundDownloads, startBackgroundDownloads, stopBackgroundDownloads, takePauseRequest, updateBackgroundDownloads,
} from "ougi-downloads";
import { getKv, setKv } from "./db";

// Holds the process while the queue has work, so downloads go on with the screen off
// (Android; Ougi 03, T04). On iOS every call is a no-op.

/** The queue waits for the network or the server this long before the hold is released. */
const IDLE_MS = 15 * 60 * 1000;
const REPORT_MS = 1000;

let ended: { promise: Promise<void>; resolve: () => void } | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let reportedAt = 0;
let reported = "";

function open() {
  if (ended) return;
  let resolve = () => {};
  const promise = new Promise<void>(done => { resolve = done; });
  ended = { promise, resolve };
}

/** The queue has files to download. */
export async function holdDownloads(wifiOnly: boolean) {
  clearTimeout(idleTimer);
  open();
  await startBackgroundDownloads(wifiOnly).catch(() => false);
  if (AppState.currentState !== "active" || (await getKv("askedNotifications", false))) return;
  await setKv("askedNotifications", true);
  askNotifications();
}

/** Files are left, but they cannot be downloaded now: wait for the network for a while. */
export function idleDownloads() {
  if (!ended) return;
  clearTimeout(idleTimer);
  // A job already stopped by the system waits for Wi‑Fi on its own: only a running one is let go.
  idleTimer = setTimeout(() => releaseDownloads(true), IDLE_MS);
}

/** Nothing to download, or the owner paused the queue. */
export function releaseDownloads(keepPending = false) {
  clearTimeout(idleTimer);
  reported = "";
  ended?.resolve();
  ended = null;
  void stopBackgroundDownloads(keepPending);
}

/** Progress for the notification. */
export function reportDownloads(text: string, percent: number) {
  const next = `${text}|${Math.round(percent)}`;
  if (!ended || next === reported || Date.now() - reportedAt < REPORT_MS) return;
  reported = next;
  reportedAt = Date.now();
  void updateBackgroundDownloads(text, percent);
}

/** Resolves when the hold is released; the headless task lives until then and keeps timers running. */
export function downloadsReleased(): Promise<void> {
  open();
  return ended!.promise;
}

export function onDownloadsPaused(pause: () => void) {
  onBackgroundDownloads(event => {
    if (event === "pause") { takePauseRequest(); pause(); }
    // The system starts the job again itself when the network is back: do not cancel it meanwhile.
    else clearTimeout(idleTimer);
  });
}
