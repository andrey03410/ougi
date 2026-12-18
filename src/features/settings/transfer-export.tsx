import { useMutation, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Download } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { formatBytes, mediaWord } from "@/lib/format";
import { useCanEdit, useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import type { LibrarySearch } from "@/lib/hibiki/contracts";
import { Button, Card, Field, Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { Hint, SwitchRow } from "./ui";

// Port of the site's TransferExport.tsx: estimates and export jobs (POST /api/jobs kind "export").

export type BackupMode = "light" | "full";
export type ShareSelection = { playlistId: string } | { itemIds: string[] } | { filter: Partial<LibrarySearch> };
type ExportMode = BackupMode | "share";
type SkippedEntry = { itemId: string; title?: string; reason: string };
type Estimate = {
  items: number;
  bytes: number;
  skipped?: SkippedEntry[];
  withoutFile?: Record<string, number>;
  withoutFileItems?: SkippedEntry[];
  nextOffset?: number | null;
};

const missingReasonLabels: Record<string, string> = {
  youtube_only: "Только ссылка YouTube",
  shared_only: "Доступ по чужой ссылке",
  no_source: "Нет источников",
  missing_file: "Файл недоступен",
  no_file: "Файл недоступен",
};
const reasonLabel = (reason: string) => missingReasonLabels[reason] ?? "Нет собственного доступного источника";

function useEstimate(mode: ExportMode, selection?: ShareSelection) {
  const online = useOnline();
  const key = mode === "share" ? (selection ? JSON.stringify(selection) : "") : mode;
  return useQuery({
    queryKey: ["hibiki", "exports", "estimate", mode, key],
    queryFn: ({ signal }) => mode === "share"
      ? api<Estimate>("/exports/estimate", "POST", { mode, ...selection }, signal)
      : api<Estimate>(`/exports/estimate?mode=${mode}`, "GET", undefined, signal),
    enabled: online && !!key,
    staleTime: 60_000,
  });
}

function useCreateExport(onDone?: () => void) {
  return useMutation({
    mutationFn: (input: { mode: ExportMode } & Record<string, unknown>) => api("/jobs", "POST", { kind: "export", input }),
    onSuccess: () => {
      onDone?.();
      toast("Экспорт запущен. Ссылка на скачивание появится в заданиях.");
      void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
      router.push("/jobs");
    },
  });
}

function EstimateStatus({ estimate }: { estimate: ReturnType<typeof useEstimate> }) {
  if (estimate.error) return (
    <View style={{ gap: space.sm }}>
      <Hint tone="err">{estimate.error.message}</Hint>
      <Button label="Повторить оценку" compact onPress={() => void estimate.refetch()} />
    </View>
  );
  if (!estimate.data) return <Hint>Считаем объём…</Hint>;
  const { items, bytes } = estimate.data;
  return <Hint>{items.toLocaleString("ru-RU")} {mediaWord(items)} · {bytes > 0 ? `около ${formatBytes(bytes)}` : "без медиафайлов"}</Hint>;
}

function EntryList({ entries }: { entries: SkippedEntry[] }) {
  return (
    <View style={{ gap: 4 }}>
      {entries.map(entry => (
        <View key={entry.itemId} style={{ flexDirection: "row", gap: space.sm }}>
          <Text variant="small" numberOfLines={1} style={{ flex: 1, color: colors.text }}>{entry.title || "Запись"}</Text>
          <Text variant="small">{reasonLabel(entry.reason)}</Text>
        </View>
      ))}
    </View>
  );
}

function UnbackedEntries({ estimate }: { estimate: Estimate }) {
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState<SkippedEntry[]>([]);
  const [next, setNext] = useState(estimate.nextOffset ?? null);
  const more = useMutation({
    mutationFn: () => api<Estimate>(`/exports/estimate?mode=full&offset=${next}`),
    onSuccess: page => { setExtra(entries => [...entries, ...(page.withoutFileItems ?? [])]); setNext(page.nextOffset ?? null); },
  });
  const reasons = Object.entries(estimate.withoutFile ?? {}).filter(([, count]) => count > 0);
  const count = reasons.reduce((sum, [, n]) => sum + n, 0);
  if (!count) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Button label={`${count.toLocaleString("ru-RU")} ${mediaWord(count)} без собственного файла`} compact kind="ghost"
        style={{ alignSelf: "flex-start" }} onPress={() => setOpen(!open)} />
      {open ? (
        <View style={{ gap: space.sm }}>
          <Hint tone="warn">Для этих записей архив сохранит карточки и доступные ссылки.</Hint>
          {reasons.map(([reason, n]) => (
            <Text key={reason} variant="small">{reasonLabel(reason)}: {n.toLocaleString("ru-RU")}</Text>
          ))}
          <EntryList entries={[...(estimate.withoutFileItems ?? []), ...extra]} />
          {more.error ? <Hint tone="err">{more.error.message}</Hint> : null}
          {next !== null ? <Button label="Показать ещё" compact busy={more.isPending} onPress={() => more.mutate()} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const backupModes = {
  light: { title: "Лёгкая копия", description: "Записи, теги, плейлисты, настройки и ссылки на источники." },
  full: { title: "Полная копия", description: "Библиотека, настройки, аудио и видео. Скачивание можно продолжить после обрыва." },
};

/** One backup kind with its options; `privateAllowed` is the account's agentPrivateBackups (the app is not a browser session). */
export function BackupExport({ mode, privateAllowed }: { mode: BackupMode; privateAllowed?: boolean }) {
  const canEdit = useCanEdit();
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeAnalytics, setIncludeAnalytics] = useState(true);
  const estimate = useEstimate(mode);
  const create = useCreateExport();
  const { title, description } = backupModes[mode];
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="heading">{title}</Text>
      <Text variant="small">{description}</Text>
      <EstimateStatus estimate={estimate} />
      {mode === "full" && estimate.data ? <UnbackedEntries estimate={estimate.data} /> : null}
      <View style={{ marginHorizontal: -space.lg }}>
        <SwitchRow title="Включить заметки" value={includeNotes} onChange={setIncludeNotes} disabled={privateAllowed === false} />
        <SwitchRow title="Включить аналитику прослушиваний" value={includeAnalytics} onChange={setIncludeAnalytics} disabled={privateAllowed === false} />
      </View>
      {privateAllowed === false ? (
        <Hint tone="warn">Из приложения копия создаётся без заметок и аналитики: на сайте не разрешён доступ агента к личным копиям (раздел «Перенос»).</Hint>
      ) : null}
      {create.error ? <Hint tone="err">{create.error.message}</Hint> : null}
      <Button label={mode === "full" ? "Создать полную копию" : "Создать лёгкую копию"} icon={Download}
        kind={mode === "full" ? "primary" : "subtle"} busy={create.isPending} disabled={!canEdit || !estimate.data}
        onPress={() => create.mutate({ mode, includeNotes, includeAnalytics })} />
    </Card>
  );
}

/** «Подборка для друзей»: a ZIP of chosen records with a playlist for any player. */
export function ShareExport({ selection, defaultTitle, onDone }: { selection?: ShareSelection; defaultTitle?: string; onDone?: () => void }) {
  const canEdit = useCanEdit();
  const [title, setTitle] = useState(defaultTitle ?? "");
  const tooMany = !!selection && "itemIds" in selection && selection.itemIds.length > 10_000;
  const estimate = useEstimate("share", tooMany ? undefined : selection);
  const create = useCreateExport(onDone);
  const skipped = estimate.data?.skipped ?? [];
  const [showSkipped, setShowSkipped] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      {selection && !tooMany ? (
        <>
          <Field label="Название подборки" value={title} maxLength={200} onChangeText={setTitle} editable={canEdit} />
          <EstimateStatus estimate={estimate} />
          {skipped.length ? (
            <>
              <Button label={`Пропущено ${skipped.length.toLocaleString("ru-RU")} ${mediaWord(skipped.length)}`} compact kind="ghost"
                style={{ alignSelf: "flex-start" }} onPress={() => setShowSkipped(!showSkipped)} />
              {showSkipped ? <EntryList entries={skipped} /> : null}
            </>
          ) : null}
        </>
      ) : null}
      {tooMany ? <Hint tone="err">В подборку можно включить до 10 000 выбранных записей.</Hint> : null}
      {create.error ? <Hint tone="err">{create.error.message}</Hint> : null}
      <Button label="Создать файл подборки" icon={Download} kind={onDone ? "primary" : "subtle"} busy={create.isPending}
        disabled={!canEdit || !selection || !estimate.data?.items || tooMany}
        onPress={() => selection && create.mutate({ mode: "share", ...selection, ...(title.trim() ? { title: title.trim() } : {}) })} />
      {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
    </View>
  );
}
