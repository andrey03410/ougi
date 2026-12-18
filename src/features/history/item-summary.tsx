import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useOnline } from "@/lib/offline";
import { Button, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { Hint, isBrowserOnly, Stat } from "@/features/settings/ui";
import { historyKeys, type ItemHistorySummary as Summary } from "./api";

export function useItemHistory(itemId: string, enabled = true) {
  const online = useOnline();
  return useQuery({
    queryKey: historyKeys.item(itemId),
    queryFn: ({ signal }) => api<{ summary: Summary; journalUrl: string }>(`/history/items/${encodeURIComponent(itemId)}`, "GET", undefined, signal),
    enabled: online && enabled && !!itemId,
    retry: false,
  });
}

export function ItemHistoryStats({ summary }: { summary: Summary }) {
  const date = (value: string | null) => (value ? new Date(value).toLocaleString("ru-RU") : "—");
  const stats: [string, string | number][] = [
    ["Запуски", summary.launches], ["Дослушивания", summary.completed], ["Частичные", summary.partial],
    ["Быстрые пропуски", summary.skipped], ["Ошибки", summary.errors], ["Прослушано", formatDuration(summary.listened)],
    ["Перемотки", summary.seeks], ["Из плейлиста", summary.fromPlaylist], ["Вне плейлиста", summary.direct],
    ["Вручную", summary.manual], ["Автопереход", summary.advance], ["Повтор", summary.repeat],
    ["Последний запуск", date(summary.lastStartedAt)], ["Последнее дослушивание", date(summary.lastCompletedAt)],
  ];
  return <View>{stats.map(([label, value]) => <Stat key={label} label={label} value={String(value)} />)}</View>;
}

/**
 * «История прослушивания» of one record (the site's ItemListeningSummary in the item drawer):
 * collapsed by default, loads GET /api/history/items/:id when opened, links to the record's journal.
 * For the record screen of the item scope.
 */
export function ItemHistorySummary({ itemId, journalLink = true }: { itemId: string; journalLink?: boolean }) {
  const [open, setOpen] = useState(false);
  const online = useOnline();
  const query = useItemHistory(itemId, open);
  const summary = query.data?.summary;
  return (
    <View style={{ gap: space.sm }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text variant="heading">История прослушивания</Text>
        {open ? <ChevronUp size={18} color={colors.text3} /> : <ChevronDown size={18} color={colors.text3} />}
      </Pressable>
      {open ? (
        !online && !summary ? <Hint>Нужна сеть, чтобы загрузить сводку.</Hint>
          : query.error ? <Hint tone="err">{isBrowserOnly(query.error) ? "Сервер отдаёт историю только в браузере." : query.error.message}</Hint>
          : !query.data ? <Hint>Загружаем сводку…</Hint>
          : (
            <>
              {summary?.launches ? <ItemHistoryStats summary={summary} /> : <Hint>Для записи пока нет истории.</Hint>}
              {journalLink ? (
                <Button label="Открыть журнал записи" compact style={{ alignSelf: "flex-start" }}
                  onPress={() => router.push({ pathname: "/history", params: { itemId } })} />
              ) : null}
            </>
          )
      ) : null}
    </View>
  );
}
