import { HardDrive, Link2, MonitorPlay, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto, SourceDto } from "@/lib/hibiki/contracts";
import { Button, Card, Pill, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { runGuarded } from "./external-use";
import {
  acknowledgedPath, deleteSourceBlock, externalUseWarning, formatMegabytes, qualityRows, sourceExternalUses,
} from "./item-model";
import { NoteEditor } from "./note-editor";
import { invalidateLibrary, setItemCache } from "./queries";
import { SourceReplacement } from "./source-replacement";

/** «Источники»: every source with status, quality, note and deletion, then the replacement form. */
export function SourcesPanel({ item, readOnly, onChanged }: { item: ItemDto; readOnly: boolean; onChanged: () => void }) {
  const borrowedOnly = !!item.shared && item.sources.every(source => source.shared);
  return (
    <View style={{ gap: space.md }}>
      {item.sources.map(source => <SourceCard key={source.id} item={item} source={source} readOnly={readOnly} onChanged={onChanged} />)}
      {!item.sources.length ? <Text variant="small">У записи нет источников.</Text> : null}
      {readOnly
        ? <Text variant="small">Нет сети — замена и удаление источников недоступны.</Text>
        : <SourceReplacement item={item} localOnly={borrowedOnly} onChanged={onChanged} />}
    </View>
  );
}

function SourceCard({ item, source, readOnly, onChanged }: { item: ItemDto; source: SourceDto; readOnly: boolean; onChanged: () => void }) {
  const Icon = source.shared ? Link2 : source.provider === "local" ? HardDrive : MonitorPlay;
  const name = source.shared ? "Источник по ссылке" : source.provider === "local" ? "Локальный файл" : "YouTube";
  const consumers = [...new Set(item.externalUses?.map(use => use.consumerTitle) ?? [])].join(", ") || "другом сервисе";
  const playing = item.audioQuality?.sourceId === source.id;
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" }}>
        <Icon size={16} color={colors.text2} />
        <Text variant="bodyStrong">{name}</Text>
        <Pill label={source.status === "available" ? "Доступен" : source.status === "unavailable" ? "Недоступен" : "Не проверен"}
          tone={source.status === "available" ? "ok" : source.status === "unavailable" ? "err" : "neutral"} />
        {source.id === item.preferredSourceId ? <Pill label="Основной" tone="acc" /> : null}
        {source.externalUse ? <Pill label={`Используется в ${consumers}`} tone="warn" /> : null}
      </View>
      {source.reason ? <Text variant="small">{source.reason}</Text> : null}
      {source.url && source.provider === "youtube" ? <Text variant="small" selectable numberOfLines={1}>{source.url}</Text> : null}
      {source.quality ? (
        <View style={{ gap: 4 }}>
          {playing ? <QualityLine label="Играет" value={item.audioQuality?.prepared ? "Подготовленная копия, качество по оригиналу" : "Этот файл"} accent /> : null}
          {qualityRows(source.quality, source.bytes).map(row => <QualityLine key={row.label} label={row.label} value={row.value} />)}
        </View>
      ) : source.provider === "local" && (source.mime || source.bytes) ? (
        <View style={{ gap: 4 }}>
          {playing && item.audioQuality ? <QualityLine label="Звук" value={item.audioQuality.label} accent /> : null}
          <QualityLine label="Файл" value={[source.mime, source.bytes ? formatMegabytes(source.bytes) : ""].filter(Boolean).join(" · ")} />
        </View>
      ) : null}
      {!source.shared ? <NoteEditor kind="source" id={source.id} readOnly={readOnly} /> : null}
      {!source.shared && !readOnly ? <DeleteSource item={item} source={source} onChanged={onChanged} /> : null}
    </Card>
  );
}

function QualityLine({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      <Text variant="small" style={{ width: 72, color: accent ? colors.accent : colors.text3 }}>{label}</Text>
      <Text variant="small" style={{ flex: 1, color: colors.text }}>{value}</Text>
    </View>
  );
}

/** Removes an extra local file; the server keeps the last playable sound and originals. */
function DeleteSource({ item, source, onChanged }: { item: ItemDto; source: SourceDto; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const blocked = deleteSourceBlock(item, source);
  if (blocked === "hidden") return null;
  if (blocked) return <Text variant="small">{blocked}</Text>;
  const name = [source.quality?.audio?.label ?? source.quality?.container ?? "Локальный файл",
    source.bytes ? formatMegabytes(source.bytes) : ""].filter(Boolean).join(" · ");

  async function remove() {
    const known = sourceExternalUses(item, source);
    const message = `Удалить файл ${name}? Запись, теги, плейлисты и история останутся. Восстановить файл нельзя.` +
      (known.length ? "\n\n" + externalUseWarning(known, "Удаление файла") : "");
    if (!(await confirm("Удалить файл?", message, known.length ? "Удалить всё равно" : "Удалить"))) return;
    setBusy(true);
    try {
      const path = `/items/${encodeURIComponent(item.id)}/sources/${encodeURIComponent(source.id)}`;
      // The uses were already confirmed above, so a known list goes with the acknowledgement.
      const result = await runGuarded(
        acknowledged => api<{ freedBytes: number; item?: ItemDto }>(acknowledgedPath(path, acknowledged || known.length > 0), "DELETE"),
        [], "Файл используется в других сервисах", "Удалить всё равно", "Удаление файла");
      if (!result) return;
      toast(result.freedBytes ? `Файл удалён, освобождено ${formatMegabytes(result.freedBytes)}` : "Источник удалён");
      if (result.item) setItemCache(result.item);
      invalidateLibrary();
      onChanged();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  return <Button compact kind="danger" icon={Trash2} label="Удалить файл" busy={busy} onPress={() => void remove()}
    style={{ alignSelf: "flex-start" }} />;
}
