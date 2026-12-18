import { CheckCircle2, Circle, Ellipsis } from "lucide-react-native";
import { memo } from "react";
import { ItemRow, type RowItem } from "@/features/common/item-row";
import { IconButton } from "@/ui/primitives";
import { colors } from "@/ui/theme";

export const ROW_HEIGHT = 68;

/** A library row with stable callbacks so FlatList rows re-render only when their own state changes. */
export const LibraryRow = memo(function LibraryRow({ row, selected, selecting, onPress, onLongPress, onMenu }: {
  row: RowItem; selected: boolean; selecting: boolean;
  onPress: (id: string) => void; onLongPress: (id: string) => void; onMenu: (id: string) => void;
}) {
  const right = selecting
    ? (selected ? <CheckCircle2 size={22} color={colors.accent} /> : <Circle size={22} color={colors.text4} />)
    : <IconButton icon={Ellipsis} label={`Действия с ${row.title}`} size={20} color={colors.text2} onPress={() => onMenu(row.id)}
        style={{ width: 40, marginRight: -8 }} />;
  return <ItemRow item={row} selected={selected} onPress={() => onPress(row.id)} onLongPress={() => onLongPress(row.id)} right={right} />;
});
