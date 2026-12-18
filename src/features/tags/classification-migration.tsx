// Port of hibiki/apps/web/src/ClassificationMigration.tsx: «Перенос разметки» as a pushed screen.
import { useQuery } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { FileJson } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api } from "@/lib/api";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Card, Empty, Pill, Skeleton, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { missingLabels } from "./taxonomy";

type SkippedChange = { itemId?: string; tagId?: string; label: string; field: string };
type Change = { before: string; after: string; count: number };
export type Batch = {
  id: string;
  state: "preview" | "applied" | "undone";
  items?: number;
  tags?: number;
  archivedTags?: number;
  incomplete?: number;
  missing?: Record<string, number>;
  favoritesAdded?: number;
  skipped?: number;
  skippedChanges?: SkippedChange[];
  performanceChanges?: Change[];
  examples?: Change[];
};
const stateNames = { preview: "Предпросмотр", applied: "Применён", undone: "Отменён" };
const latestKey = ["hibiki", "classification", "latest"] as const;

export function ClassificationMigration() {
  const canEdit = useCanEdit();
  const latest = useQuery({
    queryKey: latestKey,
    queryFn: ({ signal }) => api<{ batch: Batch | null }>("/classification/latest", "GET", undefined, signal).then(r => r.batch),
  });
  const [local, setLocal] = useState<Batch | null | undefined>(undefined);
  const [file, setFile] = useState<{ uri: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const batch = local !== undefined ? local : latest.data ?? null;
  if (!canEdit) return <Empty title="Нужна сеть" text="Перенос разметки выполняется на сервере Hibiki. Подключитесь к интернету." />;

  async function choose() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/plain", "application/octet-stream"], copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    setFile({ uri: result.assets[0].uri, name: result.assets[0].name });
    setError("");
    if (batch?.state === "preview") setLocal(null);
  }

  async function run(action: "preview" | "apply" | "undo") {
    setBusy(true);
    setError("");
    try {
      if (action === "preview" && file) {
        let data: unknown;
        try {
          data = JSON.parse(await new File(file.uri).text());
        } catch {
          throw new Error("Файл не похож на пакет разметки JSON");
        }
        setLocal(await api<Batch>("/classification/preview", "POST", data));
      } else if (batch) {
        const updated = await api<Batch>("/classification/" + batch.id + "/" + action, "POST");
        setLocal({ ...batch, ...updated });
        await queryClient.invalidateQueries({ queryKey: ["hibiki"] });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}>
      <Text variant="small">
        Пакет разметки (JSON) переносит теги и исполнение записей. Hibiki сначала покажет предпросмотр, применённый пакет можно отменить.
      </Text>
      <Card>
        <Text variant="caption">ПАКЕТ РАЗМЕТКИ (JSON)</Text>
        <Button label={file ? file.name : "Выбрать файл"} icon={FileJson} disabled={busy || !canEdit} onPress={() => void choose()} />
        <Button label="Показать предпросмотр" kind="primary" busy={busy}
          disabled={!file || busy || !canEdit} onPress={() => void run("preview")} />
      </Card>
      {latest.isPending && local === undefined ? <Skeleton height={120} />
        : latest.isError && local === undefined ? <Empty title="Не удалось загрузить пакет" text={latest.error.message}
          action={<Button label="Повторить" onPress={() => void latest.refetch()} />} />
        : batch ? <BatchReport batch={batch} busy={busy} canEdit={canEdit} onRun={action => void run(action)} /> : null}
      {error ? <Text variant="small" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text> : null}
    </ScrollView>
  );
}

function BatchReport({ batch, busy, canEdit, onRun }: {
  batch: Batch; busy: boolean; canEdit: boolean; onRun: (action: "apply" | "undo") => void;
}) {
  return (
    <Card>
      <View style={styles.head}>
        <Text variant="heading">Пакет</Text>
        <Pill label={stateNames[batch.state]} tone={batch.state === "applied" ? "ok" : batch.state === "undone" ? "neutral" : "acc"} />
      </View>
      {batch.items !== undefined ? <>
        <Text>Записей {batch.items} · Значений {batch.tags} · В архив {batch.archivedTags} · Добавится в избранное {batch.favoritesAdded}</Text>
        <Text>Требуют разметки: {batch.incomplete}</Text>
        {Object.entries(batch.missing ?? {}).map(([key, count]) => (
          <Text key={key} variant="small">• {missingLabels[key] ?? key} — {count}</Text>
        ))}
        {batch.performanceChanges?.length ? <ChangeTable title="Исполнение" columns={["Было", "Станет", "Записей"]} rows={batch.performanceChanges} /> : null}
        {batch.examples?.length ? <ChangeTable title="Примеры" columns={["Прежние теги", "Новая разметка", "Записи"]} rows={batch.examples} /> : null}
      </> : null}
      {batch.state === "preview" && batch.items !== undefined
        ? <Button label="Применить пакет" kind="primary" disabled={busy || !canEdit} busy={busy} onPress={() => onRun("apply")} /> : null}
      {batch.state === "applied"
        ? <Button label="Отменить пакет" disabled={busy || !canEdit} busy={busy} onPress={() => onRun("undo")} /> : null}
      <SkippedChanges skipped={batch.skipped} changes={batch.skippedChanges} />
    </Card>
  );
}

function ChangeTable({ title, columns, rows }: { title: string; columns: [string, string, string]; rows: Change[] }) {
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="caption">{title.toUpperCase()}</Text>
      <Text variant="small" style={{ color: colors.text3 }}>{columns.join(" → ")}</Text>
      {rows.map((row, index) => (
        <View key={index} style={styles.change}>
          <Text variant="small" style={{ flex: 1 }}>{row.before || "—"}</Text>
          <Text variant="small" style={{ flex: 1, color: colors.text }}>{row.after || "—"}</Text>
          <Text variant="small" style={styles.count}>{row.count}</Text>
        </View>
      ))}
    </View>
  );
}

export function SkippedChanges({ skipped, changes }: { skipped?: number; changes?: SkippedChange[] }) {
  if (!changes?.length) return skipped === undefined ? null : <Text variant="small">Сохранено последующих изменений: {skipped}</Text>;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="bodyStrong">Сохранено последующих изменений: {skipped ?? changes.length}</Text>
      {changes.map(({ itemId, tagId, label, field }) => (
        <View key={JSON.stringify([itemId, tagId, field])} style={styles.change}>
          <Text variant="small" style={{ flex: 1 }} numberOfLines={2}>{label}</Text>
          <Text variant="small" style={{ flex: 1 }}>{field}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  change: { flexDirection: "row", gap: space.sm, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  count: { minWidth: 40, textAlign: "right", fontVariant: ["tabular-nums"] },
});
