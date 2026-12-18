import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { authHeaders } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";

// Shapes of hibiki/apps/server/src/history.ts and the site's HistorySettings.tsx / listening-client.ts.

export type ListeningTrigger = "manual" | "advance" | "repeat";
export type ListeningOutcome = "active" | "completed" | "partial" | "skipped" | "error";
export type HistoryPreference = { enabled: boolean; serverTime: number; recordAfter: number; resetAt: string | null; pruned: boolean };

export type Attempt = {
  id: string;
  itemId: string;
  itemTitle: string;
  playlistId: string | null;
  playlistTitle: string | null;
  startedAt: string;
  outcome: ListeningOutcome;
  trigger: ListeningTrigger;
  listened: number;
  seeks: number;
};
export type Totals = { launches: number; completed: number; partial: number; skipped: number; errors: number; listened: number; seeks: number };
export type Overview = HistoryPreference & { bytes: number; overThreshold: boolean; ever: Totals; sevenDays: Totals; thirtyDays: Totals };
export type AttemptPage = { attempts: Attempt[]; nextCursor: string | null };
export type CleanupPreview = {
  count: number; unfinishedCount: number; bytes: number; attempts: Attempt[]; from: string | null; to: string; token: string | null;
};
export type Period = { month: string; count: number; bytes: number };
export type ItemHistorySummary = Totals & {
  fromPlaylist: number; direct: number; manual: number; advance: number; repeat: number;
  lastStartedAt: string | null; lastCompletedAt: string | null;
};

export const outcomeLabels: Record<ListeningOutcome, string> = {
  active: "Без отметки о завершении", completed: "Дослушано", partial: "Частично", skipped: "Быстрый пропуск", error: "Ошибка",
};
export const triggerLabels: Record<ListeningTrigger, string> = { manual: "Вручную", advance: "Автопереход", repeat: "Повтор" };

export const historyKeys = {
  summary: ["hibiki", "history", "summary"] as const,
  attempts: (url: string) => ["hibiki", "history", "attempts", url] as const,
  item: (id: string) => ["hibiki", "history", "item", id] as const,
};

const dateTime = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });
export const numbers = new Intl.NumberFormat("ru-RU");
const byteNumber = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
export const dateLabel = (value: string) => dateTime.format(new Date(value));

export function storageSize(bytes: number) {
  if (bytes < 1_000) return `${byteNumber.format(bytes)} Б`;
  if (bytes < 1_000_000) return `${byteNumber.format(bytes / 1_000)} КБ`;
  if (bytes < 1_000_000_000) return `${byteNumber.format(bytes / 1_000_000)} МБ`;
  return `${byteNumber.format(bytes / 1_000_000_000)} ГБ`;
}

function parseDay(value: string): Date | undefined {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!value.trim()) return undefined;
  if (!match) throw new Error("Дата — в виде ГГГГ-ММ-ДД");
  const date = new Date(+match[1]!, +match[2]! - 1, +match[3]!);
  if (date.getMonth() !== +match[2]! - 1) throw new Error("Такой даты нет");
  return date;
}

/** Inclusive calendar days in, exclusive API end out (the site's historyDateRange). */
export function historyDateRange(from: string, through: string) {
  const start = parseDay(from);
  const end = parseDay(through);
  if (end) end.setDate(end.getDate() + 1);
  if (start && end && start >= end) throw new Error("Дата начала должна быть раньше даты окончания или совпадать с ней.");
  return { from: start?.toISOString(), to: end?.toISOString() };
}

export function dayString(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function cleanupPrompt(periods: Period[]) {
  return [
    "Помоги выбрать период для очистки подробной истории в Hibiki. Сначала предложи один период из старых месяцев и оцени, сколько места освободится. Если возможны разные варианты, покажи до трёх.",
    "Сводные счётчики сохранятся. Период я проверю и применю самостоятельно в Hibiki.",
    "",
    "Месяц (UTC), попытки, объём в байтах",
    ...periods.map(({ month, count, bytes }) => `${month}, ${count}, ${bytes}`),
  ].join("\n");
}

export function historyUrl(path: string, filters: Record<string, string | undefined> = {}) {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (value) search.set(name, value);
  const query = search.toString();
  return "/history/" + path + (query ? "?" + query : "");
}

/** The site's «Скачать … CSV» links: the file goes to the cache and then to the system share sheet. */
export async function shareCsv(apiPath: string, fileName: string) {
  const file = new File(Paths.cache, fileName);
  try {
    const result = await File.downloadFileAsync(absoluteUrl("/api" + apiPath), file, { headers: authHeaders(), idempotent: true });
    if (!(await Sharing.isAvailableAsync())) throw new Error("На этом устройстве нельзя поделиться файлом");
    await Sharing.shareAsync(result.uri, { mimeType: "text/csv", dialogTitle: fileName, UTI: "public.comma-separated-values-text" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/\b403\b/.test(message)) throw new Error("Сервер отдаёт историю только в браузере");
    throw new Error(/\b(4|5)\d\d\b/.test(message) ? `Не удалось скачать файл: ${message}` : message);
  }
}
