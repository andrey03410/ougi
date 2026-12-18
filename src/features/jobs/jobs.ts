// Job model of hibiki/apps/web/src/JobsPage.tsx and the site's job polling (main.tsx).
import { useQuery } from "@tanstack/react-query";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useEffect, useRef } from "react";
import { api, authHeaders } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";
import type { JobDto } from "@/lib/hibiki/contracts";
import { useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import type { ArchivePreviewData } from "@/features/import/archive-preview";

export const jobsKey = ["hibiki", "jobs"] as const;
/** Site: active jobs every 3 s, the overview (with jobs) every 10 s. */
const ACTIVE_INTERVAL = 3_000;
const IDLE_INTERVAL = 10_000;

export const isActive = (job: JobDto) => job.state === "running" || job.state === "queued";

/** «Сейчас» — running and queued work, «Ранее» — finished jobs. */
export function groupsOf(jobs: JobDto[]) {
  const now = jobs.filter(isActive), earlier = jobs.filter(job => !isActive(job));
  return [{ title: "Сейчас", data: now }, { title: "Ранее", data: earlier }].filter(group => group.data.length);
}

export const JOB_NAMES: Record<string, string> = {
  "youtube-import": "Импорт из YouTube",
  "youtube-download": "Скачивание YouTube",
  "youtube-refresh": "Проверка источника",
  "shared-copy": "Создание локальной копии",
  export: "Экспорт медиатеки",
  import: "Импорт архива",
  "visual-set": "Назначение видеоряда",
  "visual-attach": "Подготовка видеоряда",
  "import-preview": "Проверка архива",
  "import-apply": "Применение архива",
};
export const STATE_NAMES: Record<JobDto["state"], string> = {
  queued: "В очереди",
  running: "Выполняется",
  done: "Завершено",
  failed: "Ошибка",
  cancelled: "Отменено",
};

/** Loose shape of `JobDto.result`: every job kind fills its own part. */
export type JobResult = {
  preview?: ArchivePreviewData & { issues?: string[]; warnings?: string[]; missingFiles?: unknown[] };
  counts?: { items: number; tags: number; playlists: number; files: number };
  duplicates?: { items: number; tags?: number; playlists?: number };
  added?: number; existing?: number; reused?: number; unavailable?: number; errors?: number;
  issues?: string[]; warnings?: string[]; missingFiles?: unknown[];
  fileName?: string; bytes?: number; replacedBy?: string; invalid?: boolean; expired?: boolean;
  privateDataExcluded?: boolean; uploading?: boolean; archiveReleased?: boolean; appliedJobId?: string;
  itemId?: string; mode?: "full" | "light" | "share";
  [key: string]: unknown;
};

export const resultOf = (job: JobDto) => (job.result ?? undefined) as JobResult | undefined;

export function titleOf(job: JobDto) {
  const result = resultOf(job);
  return result?.mode === "full" ? "Полная копия"
    : result?.mode === "light" ? "Лёгкая копия"
    : result?.mode === "share" ? "Подборка для друзей"
    : result?.preview?.kind === "backup" ? "Восстановление медиатеки"
    : result?.preview?.kind === "share" ? "Импорт подборки"
    : JOB_NAMES[job.kind] ?? job.kind;
}

/**
 * Jobs of the owner, polled like the site does: every 3 s while something runs.
 * When a job finishes the library is refreshed, as the site's overview does.
 */
export function useJobs() {
  const online = useOnline();
  const query = useQuery({
    queryKey: jobsKey,
    queryFn: ({ signal }) => api<{ jobs: JobDto[] }>("/jobs", "GET", undefined, signal).then(r => r.jobs),
    enabled: online,
    refetchInterval: q => (q.state.data?.some(isActive) ? ACTIVE_INTERVAL : IDLE_INTERVAL),
  });
  const active = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!query.data) return;
    const now = new Set(query.data.filter(isActive).map(job => job.id));
    const previous = active.current;
    active.current = now;
    if (previous && [...previous].some(id => !now.has(id)))
      void queryClient.invalidateQueries({ queryKey: ["hibiki"], predicate: q => q.queryKey[1] !== "jobs" });
  }, [query.data]);
  return query;
}

export function refreshJobs() {
  return queryClient.invalidateQueries({ queryKey: jobsKey });
}

export async function jobAction(id: string, name: "cancel" | "retry" | "apply", createPlaylist?: boolean) {
  const job = await api<JobDto>(
    name === "apply" ? `/imports/${encodeURIComponent(id)}/apply` : `/jobs/${encodeURIComponent(id)}/${name}`,
    "POST",
    createPlaylist === undefined ? undefined : { createPlaylist },
  );
  await queryClient.invalidateQueries({ queryKey: ["hibiki"] });
  return job;
}

export function getJob(id: string) {
  return api<JobDto>(`/jobs/${encodeURIComponent(id)}`);
}

/**
 * «Скачать архив»: the export ZIP goes to the app cache and the system share
 * sheet saves it where the owner chooses (Files, Drive…). The cache copy is
 * replaced by the next download of the same job.
 */
export async function downloadExport(job: JobDto, onProgress?: (written: number, total: number) => void) {
  const name = (resultOf(job)?.fileName ?? `hibiki-${job.id}.zip`).replace(/[\\/:*?"<>|]/g, "_");
  const folder = new Directory(Paths.cache, "exports");
  if (!folder.exists) folder.create({ intermediates: true });
  const target = new File(folder, name);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(absoluteUrl(`/api/jobs/${encodeURIComponent(job.id)}/download`), target, {
    headers: authHeaders(), idempotent: true,
    onProgress: onProgress ? ({ bytesWritten, totalBytes }) => onProgress(bytesWritten, totalBytes) : undefined,
  });
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType: "application/zip", dialogTitle: name, UTI: "public.zip-archive" });
  return file;
}
