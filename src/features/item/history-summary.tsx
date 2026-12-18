import { router } from "expo-router";
import { ArrowUpRight } from "lucide-react-native";
import { View } from "react-native";
import { formatDuration } from "@/lib/format";
import { Button, Card, Skeleton, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { useItemHistory } from "./queries";

const date = (value: string | null) => value ? new Date(value).toLocaleString("ru-RU") : "—";

/** «История прослушивания» of the record (site: ItemListeningSummary). */
export function HistorySummary({ id, readOnly }: { id: string; readOnly: boolean }) {
  const query = useItemHistory(id, !readOnly);
  if (readOnly) return <Text variant="small">Нет сети — история записи недоступна.</Text>;
  if (query.error) return (
    <View style={{ gap: space.sm }}>
      <Text variant="small" style={{ color: colors.danger }}>{(query.error as Error).message}</Text>
      <Button compact label="Повторить" onPress={() => void query.refetch()} style={{ alignSelf: "flex-start" }} />
    </View>
  );
  if (!query.data) return <View style={{ gap: space.sm }}><Skeleton height={20} /><Skeleton height={20} /><Skeleton height={20} /></View>;
  const s = query.data.summary;
  const stats: [string, string | number][] = [
    ["Запуски", s.launches], ["Дослушивания", s.completed], ["Частичные", s.partial], ["Быстрые пропуски", s.skipped],
    ["Ошибки", s.errors], ["Прослушано", formatDuration(s.listened)], ["Перемотки", s.seeks], ["Из плейлиста", s.fromPlaylist],
    ["Вне плейлиста", s.direct], ["Вручную", s.manual], ["Автопереход", s.advance], ["Повтор", s.repeat],
    ["Последний запуск", date(s.lastStartedAt)], ["Последнее дослушивание", date(s.lastCompletedAt)],
  ];
  return (
    <View style={{ gap: space.md }}>
      {s.launches ? (
        <Card style={{ gap: 6 }}>
          {stats.map(([label, value]) => (
            <View key={label} style={{ flexDirection: "row", gap: space.sm }}>
              <Text variant="small" style={{ flex: 1 }}>{label}</Text>
              <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{String(value)}</Text>
            </View>
          ))}
        </Card>
      ) : <Text variant="small">Для записи пока нет истории.</Text>}
      <Button compact icon={ArrowUpRight} label="Открыть журнал записи" style={{ alignSelf: "flex-start" }}
        onPress={() => router.push({ pathname: "/history", params: { item: id } })} />
    </View>
  );
}
