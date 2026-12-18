// JobReport of hibiki/apps/web/src/JobsPage.tsx.
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { formatBytes } from "@/lib/format";
import { Text } from "@/ui/primitives";
import { colors, radius, space } from "@/ui/theme";
import { ArchivePreview, Counts } from "@/features/import/archive-preview";
import type { JobResult } from "./jobs";

const warn = { color: colors.warn } as const;

export function JobReport({ result, onOpenJob }: { result: JobResult; onOpenJob?: (id: string) => void }) {
  const report: JobResult = result.preview ?? result;
  const counts = report.counts, duplicates = report.duplicates;
  const metrics: [string, unknown][] = counts
    ? [["Записей", counts.items], ["Тегов", counts.tags], ["Плейлистов", counts.playlists], ["Файлов", counts.files]]
    : [["Добавлено", report.added], ["Уже в библиотеке", report.existing ?? report.reused], ["Недоступно", report.unavailable], ["Ошибок", report.errors]];
  const numbers = metrics.filter((m): m is [string, number] => typeof m[1] === "number").map(([label, value]) => [value, label] as [number, string]);
  const notices = [...(report.issues ?? []), ...(report.warnings ?? [])];
  return (
    <View style={{ gap: space.sm }}>
      {result.preview ? <ArchivePreview preview={result.preview} /> : null}
      {!result.preview && numbers.length ? <Counts values={numbers} /> : null}
      {!result.preview && duplicates ? <Text variant="small">
        Совпадения: {duplicates.items} записей, {duplicates.tags} тегов, {duplicates.playlists} плейлистов. Существующие названия сохранятся.
      </Text> : null}
      {typeof result.fileName === "string" ? <Text variant="small">
        {result.fileName}{typeof result.bytes === "number" ? ` · ${formatBytes(result.bytes)}` : ""}
      </Text> : null}
      {typeof result.replacedBy === "string" ? (
        <Text variant="small" style={warn}>
          Экспорт заменён.{" "}
          {onOpenJob ? <Text variant="small" style={{ color: colors.accent }} onPress={() => onOpenJob(result.replacedBy!)}>Открыть свежий экспорт</Text> : null}
        </Text>
      ) : null}
      {result.invalid ? <Text variant="small" style={warn}>План скачивания недоступен. Создайте новый архив в настройках.</Text>
        : result.expired ? <Text variant="small" style={warn}>Срок скачивания истёк. Создайте новый архив в настройках.</Text> : null}
      {result.invalid ? <Text variant="small" style={warn}>Исходные файлы изменились. Создайте новый архив.</Text> : null}
      {result.privateDataExcluded ? <Text variant="small" style={warn}>
        Личные заметки и аналитика пропущены. Доступ агента можно настроить в разделе «Перенос».
      </Text> : null}
      {report.missingFiles?.length ? <Text variant="small" style={warn}>
        Локальных файлов вне архива: {report.missingFiles.length}. Их источники могут быть недоступны после переноса.
      </Text> : null}
      {notices.map((notice, index) => <Text key={index} variant="small" style={warn}>{String(notice)}</Text>)}
      {result.preview && !result.uploading ? (
        <Text variant="bodyStrong" style={{ color: result.preview.canApply ? colors.ok : colors.danger }}>
          {result.archiveReleased === true ? "Архив освобождён"
            : result.preview.canApply ? "Архив проверен. Можно применить импорт." : "Импорт заблокирован. Исправьте ошибки архива."}
        </Text>
      ) : null}
      {result.itemId ? <Text variant="small">Локальный источник добавлен к существующей записи.</Text> : null}
      <Details result={result} />
    </View>
  );
}

function Details({ result }: { result: JobResult }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(o => !o)} style={styles.summary}>
        {open ? <ChevronDown size={16} color={colors.text3} /> : <ChevronRight size={16} color={colors.text3} />}
        <Text variant="small">Технические подробности</Text>
      </Pressable>
      {open ? (
        <ScrollView horizontal style={styles.pre}>
          <Text selectable style={styles.code}>{JSON.stringify(result, null, 2)}</Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40 },
  pre: { backgroundColor: colors.s1, borderRadius: radius.sm, padding: space.sm, maxHeight: 320 },
  code: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 12, color: colors.text2 },
});
