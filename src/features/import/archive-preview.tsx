// Port of hibiki/apps/web/src/ArchivePreview.tsx.
import { StyleSheet, View } from "react-native";
import { formatBytes, mediaWord, plural } from "@/lib/format";
import { Text } from "@/ui/primitives";
import { colors, fonts, space } from "@/ui/theme";

export type ArchivePreviewData = {
  kind?: "backup" | "share";
  share?: { title: string; sharedBy: string };
  counts?: { items: number; tags: number; playlists: number; files: number };
  duplicates?: { items: number; tags?: number; playlists?: number };
  canApply?: boolean;
  bytes?: number;
  attempts?: number;
  historyRange?: { from: string; to: string };
};

const n = (value: number) => value.toLocaleString("ru-RU");
const tagsWord = (count: number) => plural(count, "тег", "тега", "тегов");
const playlistsWord = (count: number) => plural(count, "плейлист", "плейлиста", "плейлистов");
const filesWord = (count: number) => plural(count, "файл", "файла", "файлов");

export function Counts({ values }: { values: [number, string][] }) {
  return (
    <View style={styles.counts}>
      {values.map(([value, label]) => (
        <View key={label} style={styles.count}>
          <Text style={styles.value}>{n(value)}</Text>
          <Text variant="small">{label}</Text>
        </View>
      ))}
    </View>
  );
}

export function ArchivePreview({ preview }: { preview: ArchivePreviewData }) {
  const { share, counts, duplicates, attempts, historyRange } = preview;
  const shareMode = preview.kind === "share" || !!share;
  const date = (value: string) => new Date(value).toLocaleDateString("ru-RU");
  return (
    <View style={{ gap: space.sm }}>
      {share ? <Text variant="bodyStrong">Подборка «{share.title}» от {share.sharedBy}</Text> : null}
      {counts ? <Counts values={[
        [counts.items, mediaWord(counts.items)],
        ...(shareMode ? [] : [[counts.tags, tagsWord(counts.tags)], [counts.playlists, playlistsWord(counts.playlists)]] as [number, string][]),
        [counts.files, filesWord(counts.files)],
      ]} /> : null}
      {typeof preview.bytes === "number" ? <Text variant="small">Объём медиа · {formatBytes(preview.bytes)}</Text> : null}
      {duplicates ? (shareMode
        ? <Text variant="small">Уже в вашей медиатеке · {duplicates.items} {mediaWord(duplicates.items)}</Text>
        : <Text variant="small">
          Совпадения · {duplicates.items} {mediaWord(duplicates.items)}
          {duplicates.tags !== undefined ? `, ${duplicates.tags} ${tagsWord(duplicates.tags)}` : ""}
          {duplicates.playlists !== undefined ? `, ${duplicates.playlists} ${playlistsWord(duplicates.playlists)}` : ""}
        </Text>) : null}
      {attempts !== undefined ? <Text variant="small">
        Записей в журнале прослушиваний · {n(attempts)}
        {historyRange ? ` · ${date(historyRange.from)} — ${date(historyRange.to)}` : ""}
      </Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  counts: { flexDirection: "row", flexWrap: "wrap", gap: space.lg },
  count: { gap: 2 },
  value: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text, fontVariant: ["tabular-nums"] },
});
