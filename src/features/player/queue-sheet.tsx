import { ArrowDown, ArrowUp, X } from "lucide-react-native";
import { FlatList, View } from "react-native";
import { clearQueue, moveEntry, removeAt, selectIndex, usePlayer } from "@/lib/player";
import { useOffline } from "@/lib/offline";
import { formatDuration, humanDuration } from "@/lib/format";
import { Button, IconButton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { colors, space } from "@/ui/theme";

/** «Очередь»: what plays next; tap to jump, arrows to move, × to remove (feature 08 of the site). */
export function QueueSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const entries = usePlayer(s => s.entries);
  const index = usePlayer(s => s.index);
  const items = useOffline(s => s.items);
  const online = useOffline(s => s.online);
  const rest = entries.slice(index + 1).reduce((sum, e) => sum + (e.duration ?? 0), 0);
  return (
    <Sheet visible={visible} onClose={onClose} title="Очередь" full
      footer={<Button label="Очистить очередь" kind="danger" onPress={() => { clearQueue(); onClose(); }} style={{ flex: 1 }} />}>
      <Text variant="small">{entries.length} в очереди · осталось {humanDuration(rest)}</Text>
      <FlatList
        data={entries}
        keyExtractor={e => e.id}
        initialScrollIndex={Math.max(0, index - 1)}
        getItemLayout={(_, i) => ({ length: 56, offset: 56 * i, index: i })}
        style={{ maxHeight: 520 }}
        renderItem={({ item, index: i }) => {
          const current = i === index;
          const dim = !online && items[item.id]?.state !== "done";
          return (
            <View style={{ height: 56, flexDirection: "row", alignItems: "center", gap: space.sm, opacity: dim ? 0.4 : 1 }}>
              <Text variant="caption" style={{ width: 28, textAlign: "right" }}>{i + 1}</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={1} onPress={() => selectIndex(i)}
                  style={current ? { color: colors.accent } : i < index ? { color: colors.text3 } : undefined}>{item.title}</Text>
                <Text variant="small" numberOfLines={1}>{[item.subtitle, formatDuration(item.duration)].filter(Boolean).join(" · ")}</Text>
              </View>
              {!current && i > index ? <>
                <IconButton icon={ArrowUp} size={18} label="Выше" onPress={() => i - 1 > index && moveEntry(i, i - 1)} />
                <IconButton icon={ArrowDown} size={18} label="Ниже" onPress={() => i + 1 < entries.length && moveEntry(i, i + 1)} />
                <IconButton icon={X} size={18} label="Убрать из очереди" onPress={() => removeAt(i)} />
              </> : null}
            </View>
          );
        }}
      />
    </Sheet>
  );
}
