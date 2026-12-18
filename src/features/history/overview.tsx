import { useMutation } from "@tanstack/react-query";
import { View } from "react-native";
import { api } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Card, Text } from "@/ui/primitives";
import { toast, toastError } from "@/ui/toast";
import { colors, radius, space } from "@/ui/theme";
import { Hint, SwitchRow } from "@/features/settings/ui";
import { dateLabel, historyKeys, numbers, storageSize, type HistoryPreference, type Overview, type Totals } from "./api";

/** Header of the site's «История и данные»: the recording switch, journal size, notices. */
export function HistoryPreferenceCard({ overview }: { overview: Overview }) {
  const canEdit = useCanEdit();
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => api<HistoryPreference>("/history/preference", "PUT", { enabled }),
    onSuccess: (value, enabled) => {
      queryClient.setQueryData<Overview>(historyKeys.summary, previous => previous && { ...previous, ...value });
      toast(enabled ? "Запись истории включена." : "Сбор остановлен. Записанная история сохранена.");
      void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
    },
    onError: toastError,
  });
  return (
    <Card style={{ gap: space.sm, paddingHorizontal: 0 }}>
      <SwitchRow title="Записывать историю" subtitle={`Объём журнала ≈ ${storageSize(overview.bytes)}`}
        value={toggle.isPending ? !!toggle.variables : overview.enabled} disabled={!canEdit || toggle.isPending}
        onChange={value => toggle.mutate(value)} />
      <View style={{ paddingHorizontal: space.lg, gap: 4 }}>
        {!overview.enabled ? <Hint>Правила плейлистов используют историю, записанную до отключения сбора.</Hint> : null}
        {overview.resetAt ? <Hint>Последний полный сброс {dateLabel(overview.resetAt)}.</Hint> : null}
        {overview.pruned ? <Hint>Часть подробностей удалена. Показатели за 7 и 30 дней рассчитаны по оставшемуся журналу.</Hint> : null}
        {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
      </View>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: "33.33%", paddingVertical: 6 }}>
      <Text style={{ color: colors.text, fontFamily: "Onest_600SemiBold", fontSize: 17, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Text variant="small" numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** «Прослушивания по периодам»: the site's table turned into one card per period. */
export function PeriodTotals({ overview }: { overview: Overview }) {
  const periods: [string, Totals][] = [["7 дней", overview.sevenDays], ["30 дней", overview.thirtyDays], ["Всё время", overview.ever]];
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="caption">ПРОСЛУШИВАНИЯ ПО ПЕРИОДАМ</Text>
      {periods.map(([label, total]) => (
        <View key={label} style={{ backgroundColor: colors.bgRaised, borderRadius: radius.lg, padding: space.md, gap: 2 }}>
          <Text variant="bodyStrong">{label}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Metric label="Запуски" value={numbers.format(total.launches)} />
            <Metric label="Дослушано" value={numbers.format(total.completed)} />
            <Metric label="Частично" value={numbers.format(total.partial)} />
            <Metric label="Пропуски" value={numbers.format(total.skipped)} />
            <Metric label="Ошибки" value={numbers.format(total.errors)} />
            <Metric label="Перемотки" value={numbers.format(total.seeks)} />
            <Metric label="Время" value={formatDuration(total.listened)} />
          </View>
        </View>
      ))}
    </View>
  );
}
