import { ChevronRight, Ellipsis, ListMusic, NotebookPen, Pencil, Trash2 } from "lucide-react-native";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useCanEdit } from "@/lib/offline";
import { IconButton, Row, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { tagColor } from "@/ui/tag-colors";
import { colors, space } from "@/ui/theme";
import type { DirectoryRow } from "./tag-directory";

export const ROW_HEIGHT = 60;

export const TagRow = memo(function TagRow({ row, count, note, onOpen, onToggle, onMenu }: {
  row: DirectoryRow;
  count: number | undefined;
  note: boolean;
  onOpen: (row: DirectoryRow) => void;
  onToggle: (row: DirectoryRow) => void;
  onMenu: (row: DirectoryRow) => void;
}) {
  const { tag } = row;
  const c = tagColor(tag);
  return (
    <View style={[styles.row, { paddingLeft: space.sm + Math.min(row.depth, 6) * 18 }]}>
      {row.branch ? (
        <Pressable accessibilityRole="button" accessibilityLabel={(row.expanded ? "Свернуть " : "Раскрыть ") + tag.name}
          accessibilityState={{ expanded: row.expanded }} onPress={() => onToggle(row)} style={styles.arrow} hitSlop={4}>
          <ChevronRight size={18} color={c} style={row.expanded ? { transform: [{ rotate: "90deg" }] } : undefined} />
        </Pressable>
      ) : <View style={styles.arrow}><View style={[styles.dot, { backgroundColor: c }]} /></View>}
      <Pressable accessibilityRole="button" accessibilityLabel={"Открыть записи с тегом " + tag.name}
        onPress={() => onOpen(row)} onLongPress={() => onMenu(row)} style={({ pressed }) => [styles.name, pressed && { opacity: 0.6 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{tag.name}</Text>
          {note ? <NotebookPen size={13} color={colors.text3} accessibilityLabel="Есть заметка" /> : null}
        </View>
        {row.path ? <Text variant="small" numberOfLines={1}>{row.path}</Text> : null}
      </Pressable>
      <Text variant="small" style={styles.count}>{count ?? "—"}</Text>
      <IconButton icon={Ellipsis} size={18} color={colors.text3} label={"Действия с тегом " + tag.name} onPress={() => onMenu(row)} />
    </View>
  );
});

/** Touch replacement of the site's TagRowMenu popover. */
export function TagMenuSheet({ row, onClose, onOpen, onEdit, onRemove }: {
  row: DirectoryRow | null;
  onClose: () => void;
  onOpen: (row: DirectoryRow) => void;
  onEdit: (row: DirectoryRow) => void;
  onRemove: (row: DirectoryRow) => void;
}) {
  const canEdit = useCanEdit();
  return (
    <Sheet visible={!!row} onClose={onClose} title={row?.tag.name}>
      {row ? <View style={{ marginHorizontal: -space.lg }}>
        <Row title="Открыть записи" left={<ListMusic size={20} color={colors.text2} />} onPress={() => onOpen(row)} />
        <Row title="Изменить" subtitle={canEdit ? undefined : "Нет сети — изменения недоступны"} dimmed={!canEdit}
          left={<Pencil size={20} color={colors.text2} />} onPress={canEdit ? () => onEdit(row) : undefined} />
        <Row title="Удалить" subtitle={canEdit ? undefined : "Нет сети — изменения недоступны"} dimmed={!canEdit}
          left={<Trash2 size={20} color={colors.danger} />} onPress={canEdit ? () => onRemove(row) : undefined} />
      </View> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, flexDirection: "row", alignItems: "center", paddingRight: space.xs, gap: 2 },
  arrow: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center" },
  count: { minWidth: 44, textAlign: "right", fontVariant: ["tabular-nums"] },
});
