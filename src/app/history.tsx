import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Download, RefreshCw } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { api } from "@/lib/api";
import { useCanEdit, useOffline, useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { usePlaylistNames } from "@/features/settings/api";
import { SelectSheet } from "@/features/settings/select-sheet";
import { ErrorState, Hint, LoadingRows, NeedNetwork, isBrowserOnly } from "@/features/settings/ui";
import {
  historyDateRange, historyKeys, historyUrl, outcomeLabels, shareCsv, type Attempt, type AttemptPage, type ListeningOutcome, type Overview,
} from "@/features/history/api";
import { CleanupSheet } from "@/features/history/cleanup";
import { ItemHistoryStats, useItemHistory } from "@/features/history/item-summary";
import {
  AttemptRow, AttemptSheet, ChipRow, emptyFilters, FilterChip, periodDays, type JournalFilters, type PeriodPreset,
} from "@/features/history/journal";
import { HistoryPreferenceCard, PeriodTotals } from "@/features/history/overview";
import { Button, Card, Empty, Field, IconButton, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors, space } from "@/ui/theme";

const periodLabels: Record<PeriodPreset, string> = { all: "Всё время", today: "Сегодня", "7": "7 дней", "30": "30 дней", custom: "Свой период" };

/** Listening history: the site's «История и данные» (HistorySettings) as a screen. Param `itemId` opens one record's journal. */
export default function HistoryScreen() {
  const params = useLocalSearchParams<{ itemId?: string; playlistId?: string }>();
  const online = useOnline();
  const canEdit = useCanEdit();
  const [filters, setFilters] = useState<JournalFilters>({ ...emptyFilters, itemId: params.itemId ?? "", playlistId: params.playlistId ?? "" });
  useEffect(() => {
    setFilters(previous => ({ ...previous, itemId: params.itemId ?? "", playlistId: params.playlistId ?? previous.playlistId }));
  }, [params.itemId, params.playlistId]);
  const [picker, setPicker] = useState<"playlist" | "outcome">();
  const [selected, setSelected] = useState<Attempt>();
  const [cleanOpen, setCleanOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(filters.period === "custom");
  const playlists = usePlaylistNames(picker === "playlist" || !!filters.playlistId);
  const offlineTitle = useOffline(s => (filters.itemId ? s.snapshot[filters.itemId]?.title : undefined));

  const summary = useQuery({
    queryKey: historyKeys.summary,
    queryFn: ({ signal }) => api<Overview>("/history/summary", "GET", undefined, signal),
    enabled: online,
    retry: (count, error) => !isBrowserOnly(error) && count < 2,
  });

  let range: { from?: string; to?: string } = {};
  let dateError = "";
  const days = periodDays(filters);
  try { range = historyDateRange(days.from, days.through); } catch (error) { dateError = (error as Error).message; }
  const apiFilters = { ...range, itemId: filters.itemId || undefined, playlistId: filters.playlistId || undefined, outcome: filters.outcome || undefined };
  const baseUrl = historyUrl("attempts", apiFilters);

  const journal = useInfiniteQuery({
    queryKey: historyKeys.attempts(baseUrl),
    queryFn: ({ pageParam, signal }) => api<AttemptPage>(historyUrl("attempts", { ...apiFilters, cursor: pageParam }), "GET", undefined, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
    enabled: online && !dateError && !(summary.error && isBrowserOnly(summary.error)),
    retry: (count, error) => !isBrowserOnly(error) && count < 2,
  });
  const attempts = useMemo(() => journal.data?.pages.flatMap(page => page.attempts) ?? [], [journal.data]);
  const itemHistory = useItemHistory(filters.itemId, !!filters.itemId);

  const reset = useMutation({
    mutationFn: () => api("/history/reset", "POST", { confirm: true }),
    onSuccess: () => {
      toast("Журнал и сводка удалены.");
      void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
    },
    onError: toastError,
  });
  async function askReset() {
    if (await confirm("Полный сброс истории?",
      "Полный сброс удалит журнал и все счётчики прослушиваний. Состав живых плейлистов с правилами истории изменится.", "Подтвердить полный сброс"))
      reset.mutate();
  }
  async function download(path: string, name: string) {
    try { await shareCsv(path, name); } catch (error) { toastError(error); }
  }
  const set = (patch: Partial<JournalFilters>) => setFilters(previous => ({ ...previous, ...patch }));

  const itemTitle = attempts.find(a => a.itemId === filters.itemId)?.itemTitle || offlineTitle || "Выбранная запись";
  const playlistTitle = playlists.data?.find(p => p.id === filters.playlistId)?.title
    || attempts.find(a => a.playlistId === filters.playlistId)?.playlistTitle || "Выбранный плейлист";

  if (!online && !summary.data) return <><Stack.Screen options={{ title: "История" }} /><NeedNetwork /></>;
  if (summary.error && isBrowserOnly(summary.error)) return (
    <>
      <Stack.Screen options={{ title: "История" }} />
      <ErrorState error={summary.error} sitePath={`/settings?section=history${filters.itemId ? `&historyItem=${encodeURIComponent(filters.itemId)}` : ""}#history`} />
    </>
  );

  const header = (
    <View style={{ padding: space.lg, gap: space.lg }}>
      <Text variant="small">Журнал прослушиваний и сводка для правил плейлистов.</Text>
      {summary.data ? <HistoryPreferenceCard overview={summary.data} /> : summary.error
        ? <ErrorState error={summary.error} onRetry={() => void summary.refetch()} /> : <LoadingRows count={2} />}
      {summary.data ? <PeriodTotals overview={summary.data} /> : null}

      {filters.itemId ? (
        <Card style={{ gap: space.sm }}>
          <Text variant="heading" numberOfLines={2}>{itemTitle}</Text>
          {itemHistory.data?.summary.launches ? <ItemHistoryStats summary={itemHistory.data.summary} />
            : itemHistory.data ? <Hint>Для записи пока нет истории.</Hint> : itemHistory.error ? <Hint tone="err">{itemHistory.error.message}</Hint> : <Hint>Загружаем сводку…</Hint>}
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text variant="title" style={{ flex: 1 }}>Журнал</Text>
          <IconButton icon={RefreshCw} label="Обновить" onPress={() => { void summary.refetch(); void journal.refetch(); }} />
        </View>
        <ChipRow>
          {(["all", "today", "7", "30", "custom"] as PeriodPreset[]).map(period => (
            <FilterChip key={period} label={periodLabels[period]} active={filters.period === period}
              onPress={() => { set({ period }); setCustomOpen(period === "custom"); }} />
          ))}
        </ChipRow>
        {customOpen && filters.period === "custom" ? (
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Field label="С даты" placeholder="ГГГГ-ММ-ДД" value={filters.from} maxLength={10} keyboardType="numbers-and-punctuation"
                onChangeText={from => set({ from })} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="По дату" placeholder="ГГГГ-ММ-ДД" value={filters.through} maxLength={10} keyboardType="numbers-and-punctuation"
                onChangeText={through => set({ through })} />
            </View>
          </View>
        ) : null}
        <ChipRow>
          {filters.itemId ? <FilterChip label={itemTitle} active onPress={() => undefined} onClear={() => set({ itemId: "" })} /> : null}
          <FilterChip label={filters.playlistId ? playlistTitle : "Все плейлисты"} active={!!filters.playlistId}
            onPress={() => setPicker("playlist")} onClear={filters.playlistId ? () => set({ playlistId: "" }) : undefined} />
          <FilterChip label={filters.outcome ? outcomeLabels[filters.outcome] : "Все исходы"} active={!!filters.outcome}
            onPress={() => setPicker("outcome")} onClear={filters.outcome ? () => set({ outcome: "" }) : undefined} />
        </ChipRow>
        <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
          <Button label="Сводка CSV" icon={Download} compact onPress={() => void download("/history/summary.csv", "hibiki-listening-summary.csv")} />
          {!dateError ? (
            <Button label="История CSV" icon={Download} compact
              onPress={() => void download(historyUrl("attempts.csv", apiFilters), "hibiki-listening-history.csv")} />
          ) : null}
        </View>
        {dateError ? <Hint tone="err">{dateError}</Hint> : null}
      </View>
    </View>
  );

  const footer = (
    <View style={{ padding: space.lg, gap: space.md }}>
      {journal.isFetchingNextPage ? <ActivityIndicator color={colors.accent} /> : null}
      {journal.hasNextPage && !journal.isFetchingNextPage ? <Button label="Показать ещё" onPress={() => void journal.fetchNextPage()} /> : null}
      <Text variant="title">Очистка истории</Text>
      {summary.data?.overThreshold ? <Hint tone="warn">Журнал превысил 1 ГБ. Подберите период для очистки.</Hint> : null}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Button label="Выбрать период" style={{ flex: 1 }} disabled={!canEdit} onPress={() => setCleanOpen(true)} />
        <Button label="Полный сброс" kind="danger" style={{ flex: 1 }} busy={reset.isPending} disabled={!canEdit} onPress={() => void askReset()} />
      </View>
      {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: "История" }} />
      <FlatList
        data={dateError ? [] : attempts}
        keyExtractor={attempt => attempt.id}
        renderItem={({ item }) => <AttemptRow attempt={item} onPress={() => setSelected(item)} />}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ListEmptyComponent={dateError ? undefined : journal.isLoading ? <View style={{ paddingHorizontal: space.lg }}><LoadingRows count={5} height={64} /></View>
          : journal.error ? <ErrorState error={journal.error} onRetry={() => void journal.refetch()} />
          : <Empty title="За выбранный период попыток нет" />}
        onEndReached={() => { if (journal.hasNextPage && !journal.isFetchingNextPage) void journal.fetchNextPage(); }}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={summary.isRefetching || (journal.isRefetching && !journal.isFetchingNextPage)}
          onRefresh={() => { if (online) { void summary.refetch(); void journal.refetch(); } }}
          tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.pop} />}
      />
      <SelectSheet visible={picker === "playlist"} onClose={() => setPicker(undefined)} title="Плейлист" searchable
        value={filters.playlistId}
        options={[{ id: "", label: "Все плейлисты" }, ...(playlists.data ?? []).map(p => ({ id: p.id, label: p.title }))]}
        onSelect={playlistId => set({ playlistId })} />
      <SelectSheet visible={picker === "outcome"} onClose={() => setPicker(undefined)} title="Исход" value={filters.outcome}
        options={[{ id: "", label: "Все исходы" }, ...Object.entries(outcomeLabels).map(([id, label]) => ({ id, label }))]}
        onSelect={outcome => set({ outcome: outcome as ListeningOutcome | "" })} />
      <AttemptSheet attempt={selected} onClose={() => setSelected(undefined)}
        onFilterItem={attempt => set({ itemId: attempt.itemId })}
        onFilterPlaylist={attempt => set({ playlistId: attempt.playlistId ?? "" })} />
      <CleanupSheet visible={cleanOpen} onClose={() => setCleanOpen(false)} overThreshold={!!summary.data?.overThreshold}
        onShowPeriod={(from, through) => {
          setFilters({ ...emptyFilters, period: "custom", from, through });
          setCustomOpen(true);
        }} />
    </>
  );
}
