import { plural } from "@/lib/format";

// What the card at the top of «Скачанное» says and offers. Pure: unit-tested.
// The library refresh runs next to the downloads, so its phase never hides a running queue:
// a «Продолжить» shown over a running queue turned into «Приостановить» under the owner's finger (Ougi 04).

export type SyncPhase = "idle" | "library" | "playlists" | "waiting-wifi" | "offline" | "error";

export type StatusInput = {
  phase: SyncPhase;
  message: string | null;
  online: boolean;
  /** The queue is downloading or about to retry. */
  running: boolean;
  /** The owner pressed «Приостановить». */
  paused: boolean;
  queued: number;
  active: { title: string }[];
};

export type DownloadStatus = {
  text: string;
  tone: "normal" | "warn" | "danger";
  icon: "queue" | "wifi" | "error" | "done";
  action: "pause" | "resume" | null;
  /** The bar of the whole queue. */
  progress: boolean;
};

export function downloadStatus({ phase, message, online, running, paused, queued, active }: StatusInput): DownloadStatus {
  const files = `${queued} ${plural(queued, "файл", "файла", "файлов")} в очереди`;
  const base = { tone: "normal", icon: queued ? "queue" : "done", action: null, progress: false } as const;
  if (!online || phase === "offline") return { ...base, text: "Нет сети — играет только скачанное", tone: "warn" };
  if (paused && queued) return { ...base, text: `На паузе: ${files}`, action: "resume", progress: true };
  if (running) {
    const text = active[0] ? `Скачиваем «${active[0].title}»${active.length > 1 ? ` и ещё ${active.length - 1}` : ""}` : `Продолжаем скачивание: ${files}`;
    return { ...base, text, action: "pause", progress: true };
  }
  if (phase === "waiting-wifi" && queued) return { ...base, text: `Ждём Wi‑Fi: ${files}`, tone: "warn", icon: "wifi" };
  if (phase === "library" || phase === "playlists") return { ...base, text: "Обновляем список медиатеки…" };
  if (phase === "error") return { ...base, text: message ?? "Синхронизация не удалась", tone: "danger", icon: "error", action: queued ? "resume" : null };
  return queued ? { ...base, text: `Не скачано: ${files}`, action: "resume" } : { ...base, text: "Всё скачано" };
}
