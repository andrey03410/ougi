// One job of hibiki/apps/web/src/JobsPage.tsx (renderJob) for touch.
import { CircleAlert, CircleCheck, Download, RefreshCw, Square, SquareCheck } from "lucide-react-native";
import { memo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import type { JobDto } from "@/lib/hibiki/contracts";
import { formatBytes } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { Button, Card, Pill, ProgressBar, Text } from "@/ui/primitives";
import { toast, toastError } from "@/ui/toast";
import { alpha, colors, space } from "@/ui/theme";
import { JobReport } from "./job-report";
import { STATE_NAMES, downloadExport, isActive, jobAction, resultOf, titleOf } from "./jobs";

const tones = { queued: "neutral", running: "acc", done: "ok", failed: "err", cancelled: "neutral" } as const;

export const JobCard = memo(function JobCard({ job, onResult, onOpenJob }: {
  job: JobDto;
  /** Shows the outcome of an applied import (the site's «Результат импорта» modal). */
  onResult: (job: JobDto) => void;
  onOpenJob: (id: string) => void;
}) {
  const canEdit = useCanEdit();
  const [pending, setPending] = useState("");
  const [withPlaylist, setWithPlaylist] = useState(true);
  const [download, setDownload] = useState<number | null>(null);
  const active = isActive(job);
  const result = resultOf(job);
  const isPreview = job.kind === "import" && job.state === "done" && result?.preview?.canApply === true;
  const archiveReleased = isPreview && result?.archiveReleased === true;
  const sharePreview = isPreview ? result?.preview?.share : undefined;
  const downloadable = job.kind === "export" && job.state === "done" && !result?.replacedBy && !result?.expired && !result?.invalid;
  const uploading = active && result?.uploading === true;
  const appliedJobId = archiveReleased && typeof result?.appliedJobId === "string" ? result.appliedJobId : undefined;
  const percent = Math.min(100, Math.round(job.progress * 100));

  async function run(name: "cancel" | "retry" | "apply") {
    setPending(name);
    try {
      const updated = await jobAction(job.id, name, name === "apply" && sharePreview ? withPlaylist : undefined);
      if (name === "apply" && updated.state === "done") onResult(updated);
      else toast(name === "cancel" ? "Задание отменено" : name === "retry" ? "Задание добавлено на повтор" : "Импорт запущен");
    } catch (e) {
      toastError(e);
    } finally {
      setPending("");
    }
  }

  async function save() {
    setDownload(0);
    try {
      await downloadExport(job, (written, total) => setDownload(total > 0 ? written / total : 0));
    } catch (e) {
      toastError(e);
    } finally {
      setDownload(null);
    }
  }

  const color = job.state === "done" ? colors.ok : job.state === "failed" ? colors.danger : colors.accent;
  return (
    <Card style={{ marginHorizontal: space.lg, marginBottom: space.md }}>
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: alpha(color, 0.14) }]}>
          {active ? <ActivityIndicator color={colors.accent} />
            : job.state === "done" ? <CircleCheck size={22} color={colors.ok} />
            : job.state === "failed" ? <CircleAlert size={22} color={colors.danger} />
            : <Download size={22} color={colors.text3} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="heading" numberOfLines={2}>{titleOf(job)}</Text>
          <Text variant="small">
            {new Date(job.createdAt).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
            {job.attempt > 1 ? ` · Попытка ${job.attempt}` : ""}
          </Text>
        </View>
        <Pill label={uploading ? "Загрузка" : STATE_NAMES[job.state]} tone={tones[job.state]} />
      </View>
      {active ? (
        <View style={{ gap: 6 }}>
          <ProgressBar value={job.progress} height={6} />
          <View style={styles.meta}>
            <Text variant="small" style={{ flex: 1 }}>
              {uploading
                ? job.total ? `Загружаем архив · ${formatBytes(job.completed)} из ${formatBytes(job.total)}` : "Загружаем архив"
                : job.state === "queued" ? "Ожидает свободного обработчика" : `${job.completed} из ${job.total || "…"}`}
            </Text>
            <Text variant="small" style={{ fontVariant: ["tabular-nums"] }}>{percent}%</Text>
          </View>
        </View>
      ) : null}
      {job.error ? <Text variant="small" style={{ color: colors.danger }}>{job.error}</Text> : null}
      {result ? <JobReport result={result} onOpenJob={onOpenJob} /> : null}
      {sharePreview && !archiveReleased ? (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: withPlaylist }} disabled={pending === "apply"}
          onPress={() => setWithPlaylist(v => !v)} style={styles.check}>
          {withPlaylist ? <SquareCheck size={20} color={colors.accent} /> : <Square size={20} color={colors.text3} />}
          <Text style={{ flex: 1 }}>Создать плейлист «{sharePreview.title} (от {sharePreview.sharedBy})»</Text>
        </Pressable>
      ) : null}
      {download !== null ? <ProgressBar value={download} /> : null}
      <View style={styles.actions}>
        {active ? <Button label="Отменить" busy={pending === "cancel"} disabled={!canEdit} onPress={() => void run("cancel")} /> : null}
        {job.kind !== "visual-attach" && (job.state === "failed" || job.state === "cancelled")
          ? <Button label="Повторить" icon={RefreshCw} busy={pending === "retry"} disabled={!canEdit} onPress={() => void run("retry")} /> : null}
        {downloadable ? <Button label="Скачать архив" icon={Download} kind="primary" busy={download !== null}
          disabled={!canEdit} onPress={() => void save()} /> : null}
        {isPreview && !archiveReleased ? <Button label="Применить импорт" kind="primary" busy={pending === "apply"}
          disabled={!canEdit} onPress={() => void run("apply")} /> : null}
        {appliedJobId ? <Button label="Открыть результат" onPress={() => onOpenJob(appliedJobId)} /> : null}
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.md },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  meta: { flexDirection: "row", alignItems: "center", gap: space.sm },
  check: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
