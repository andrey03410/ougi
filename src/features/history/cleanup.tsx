import { useMutation } from "@tanstack/react-query";
import { Copy, Download } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Field, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors, radius, space } from "@/ui/theme";
import { Hint } from "@/features/settings/ui";
import { copyText } from "@/features/settings/tokens";
import {
  cleanupPrompt, dateLabel, historyDateRange, historyUrl, numbers, outcomeLabels, shareCsv, storageSize,
  type CleanupPreview, type Period,
} from "./api";

/** «Очистка истории → Выбрать период» of the site: preview first, deletion only from a preview token. */
export function CleanupSheet({ visible, onClose, overThreshold, onShowPeriod }: {
  visible: boolean; onClose: () => void; overThreshold: boolean; onShowPeriod: (from: string, through: string) => void;
}) {
  const canEdit = useCanEdit();
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [prompt, setPrompt] = useState("");
  const [preview, setPreview] = useState<CleanupPreview>();
  const [error, setError] = useState("");
  useEffect(() => { if (!visible) { setPreview(undefined); setPrompt(""); setError(""); } }, [visible]);

  const context = useMutation({
    mutationFn: () => api<{ periods: Period[] }>("/history/cleanup/context"),
    onSuccess: ({ periods }) => setPrompt(cleanupPrompt(periods)),
    onError: failure => setError(failure.message),
  });
  const previewRun = useMutation({
    mutationFn: () => api<CleanupPreview>("/history/cleanup/preview", "POST", historyDateRange(from, through)),
    onMutate: () => { setPreview(undefined); setError(""); },
    onSuccess: setPreview,
    onError: failure => setError(failure.message),
  });
  const confirmRun = useMutation({
    mutationFn: (token: string) => api<{ deleted: number }>("/history/cleanup/confirm", "POST", { token }),
    onSuccess: ({ deleted }) => {
      toast(`Удалено попыток — ${numbers.format(deleted)}.`);
      void queryClient.invalidateQueries({ queryKey: ["hibiki", "history"] });
      onClose();
    },
    onError: failure => setError(failure.message),
  });

  function runPreview() {
    if (!through.trim()) return;
    try { historyDateRange(from, through); } catch (failure) { setError((failure as Error).message); return; }
    previewRun.mutate();
  }
  async function askDelete(token: string, count: number) {
    if (await confirm("Удалить подробности за период?", `К удалению — ${numbers.format(count)}. Сводные счётчики сохранятся.`, "Подтвердить удаление"))
      confirmRun.mutate(token);
  }
  async function downloadPeriod(p: CleanupPreview) {
    try { await shareCsv(historyUrl("attempts.csv", { from: p.from ?? undefined, to: p.to }), "hibiki-listening-history.csv"); }
    catch (failure) { toastError(failure); }
  }

  const busy = previewRun.isPending || confirmRun.isPending || !canEdit;
  return (
    <Sheet visible={visible} onClose={onClose} title="Очистка истории" full>
      {overThreshold ? (
        <View style={{ gap: space.sm }}>
          <Hint tone="warn">Журнал превысил 1 ГБ. Hibiki продолжит записывать историю и хранить прошлые попытки.</Hint>
          <Button label="Подобрать очистку с агентом" compact busy={context.isPending} disabled={!canEdit} onPress={() => context.mutate()} />
        </View>
      ) : null}
      {prompt ? (
        <View style={{ gap: space.sm }}>
          <Text variant="caption">КОНТЕКСТ ДЛЯ АГЕНТА</Text>
          <View style={{ backgroundColor: colors.s2, borderRadius: radius.md, padding: space.md, maxHeight: 180 }}>
            <Text selectable variant="small" style={{ color: colors.text }}>{prompt}</Text>
          </View>
          <Button label="Скопировать" icon={Copy} compact onPress={() => void copyText(prompt, "Контекст скопирован.")} />
        </View>
      ) : null}
      <Hint>При очистке периода сохраняются попытки без отметки о завершении, счётчики и даты запусков.</Hint>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="С даты" placeholder="ГГГГ-ММ-ДД" value={from} maxLength={10} keyboardType="numbers-and-punctuation"
            editable={!busy} onChangeText={value => { setFrom(value); setPreview(undefined); }} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="По дату" placeholder="ГГГГ-ММ-ДД" value={through} maxLength={10} keyboardType="numbers-and-punctuation"
            editable={!busy} onChangeText={value => { setThrough(value); setPreview(undefined); }} />
        </View>
      </View>
      <Button label="Предпросмотр" busy={previewRun.isPending} disabled={busy || !through.trim()} onPress={runPreview} />
      {error ? <Hint tone="err">{error}</Hint> : null}
      {preview ? (
        <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
          <Text variant="body">
            {preview.from ? `С ${dateLabel(preview.from)} до ` : "До "}{dateLabel(preview.to)}.
            {" "}К удалению — {numbers.format(preview.count)}. Объём подробностей — около {storageSize(preview.bytes)}.
          </Text>
          {preview.unfinishedCount > 0 ? (
            <Hint>В журнале останутся попытки без отметки о завершении — {numbers.format(preview.unfinishedCount)}.</Hint>
          ) : null}
          {preview.attempts.map(attempt => (
            <Text key={attempt.id} variant="small" numberOfLines={1}>
              {dateLabel(attempt.startedAt)} · {attempt.itemTitle || "Удалённая запись"} · {outcomeLabels[attempt.outcome]}
            </Text>
          ))}
          {preview.count > 0 || preview.unfinishedCount > 0 ? (
            <View style={{ gap: space.sm }}>
              <Button label="Показать период в журнале" compact onPress={() => { onShowPeriod(from, through); onClose(); }} />
              <Button label="Скачать этот период CSV" icon={Download} compact onPress={() => void downloadPeriod(preview)} />
              {preview.token ? (
                <Button label="Подтвердить удаление" kind="danger" busy={confirmRun.isPending} disabled={busy}
                  onPress={() => void askDelete(preview.token!, preview.count)} />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}
