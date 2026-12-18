import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { Plus, RefreshCw } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, FlatList, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { RowItem } from "@/features/common/item-row";
import { rowFromItem, rowFromOffline } from "@/features/common/rows";
import { ApiError } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { mediaWord, plural } from "@/lib/format";
import { localCopy, useCanEdit, useOffline, useOnline, type OfflineItem } from "@/lib/offline";
import { entryFromOffline, playEntries, type PlayEntry } from "@/lib/player";
import { Button, Empty, Screen, Skeleton, Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { entriesFor, itemFromOffline, playResult, shuffleEntries } from "./actions";
import { BrowseTile } from "./browse";
import { fallsBackToSnapshot, resultIds, sectionCovers, useDebounced, useLibraryPages, useLibraryTags } from "./data";
import { FilterSheet, SortSheet } from "./filter-sheet";
import { currentSource, sourceChildren, withSource } from "./filters";
import { ActiveFilters, ResultsBar, SearchBar, SourceTabs, SourceTrail, TitleBar } from "./header";
import { ItemActionsSheet } from "./item-actions";
import { LibraryRow, ROW_HEIGHT } from "./library-row";
import { searchSnapshot, snapshotCatalog } from "./offline-search";
import { hasAnyFilter, librarySearchForTag, useLibraryState, type LibrarySearch } from "./search";
import { SelectionBar, SelectionTop } from "./selection";
import type { CatalogTag } from "./taxonomy";

type Entry = { id: string; row: RowItem };
const itemRows = new WeakMap<ItemDto, RowItem>();
const offlineRows = new WeakMap<OfflineItem, RowItem>();
const rowOf = (item: ItemDto) => itemRows.get(item) ?? (itemRows.set(item, rowFromItem(item)), itemRows.get(item)!);
const offlineRowOf = (item: OfflineItem) => offlineRows.get(item) ?? (offlineRows.set(item, rowFromOffline(item)), offlineRows.get(item)!);

/** «Медиатека» tab: port of the site's LibraryPage for the phone (list and browse views). */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ tag?: string; q?: string }>();
  const online = useOnline();
  const canEdit = useCanEdit();
  const search = useLibraryState(s => s.search);
  const setSearch = useLibraryState(s => s.setSearch);
  const view = useLibraryState(s => s.view);
  const setView = useLibraryState(s => s.setView);
  const snapshot = useOffline(s => s.snapshot);
  const snapshotOrder = useOffline(s => s.snapshotOrder);

  // Links from other screens: «records with this tag» and a text search.
  useEffect(() => {
    if (!params.tag && params.q === undefined) return;
    if (params.tag) { setSearch(current => librarySearchForTag(current, params.tag!)); setView("list"); }
    if (params.q !== undefined) setSearch(current => ({ ...current, query: params.q ?? "" }));
    router.setParams({ tag: undefined, q: undefined });
  }, [params.tag, params.q, setSearch, setView]);

  // The server list is used while it answers; without network (or if it refuses the app) the snapshot is listed.
  const [serverRefused, setServerRefused] = useState<ApiError | null>(null);
  useEffect(() => { if (online) setServerRefused(null); }, [online]);
  const tags = useLibraryTags(online);
  const localCatalog = useMemo(() => snapshotCatalog(snapshot, snapshotOrder), [snapshot, snapshotOrder]);
  const catalog = tags.loaded ? tags.catalog : localCatalog;
  const fromServer = online && !serverRefused;
  const pages = useLibraryPages(search, catalog, fromServer && (!search.tagIds.length || tags.loaded));
  useEffect(() => {
    if (fallsBackToSnapshot(pages.error)) setServerRefused(pages.error as ApiError);
  }, [pages.error]);

  const offlineQuery = useDebounced(search.query, 200);
  const offlineResult = useMemo(() => (fromServer ? null
    : searchSnapshot(snapshot, snapshotOrder, { ...search, query: offlineQuery }, catalog)), [fromServer, snapshot, snapshotOrder, search, offlineQuery, catalog]);

  const loaded = useMemo(() => new Map(pages.items.map(item => [item.id, item])), [pages.items]);
  const entries = useMemo<Entry[]>(() => (offlineResult
    ? offlineResult.ids.map(id => ({ id, row: offlineRowOf(snapshot[id]!) }))
    : pages.items.map(item => ({ id: item.id, row: rowOf(item) }))), [offlineResult, pages.items, snapshot]);
  const total = offlineResult ? offlineResult.ids.length : pages.total;
  const counts = offlineResult ? offlineResult.counts : pages.tagCounts;
  const audioCounts = offlineResult ? offlineResult.audioCounts : pages.audioCounts;
  const libraryTotal = useRef(0);
  if (fromServer && !hasAnyFilter(search) && pages.items.length) libraryTotal.current = pages.total;

  // ---------------------------------------------------------------- selection
  const [selected, setSelected] = useState<string[]>([]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selecting = selected.length > 0;
  const [selectingAll, setSelectingAll] = useState(false);
  useEffect(() => { setSelected([]); }, [fromServer]);
  // Android «back» leaves selection mode first.
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setSelected([]); return true; });
    return () => sub.remove();
  }, [selecting]);

  // ---------------------------------------------------------------- playback
  /** Entries of the visible result that can play now: without network only downloaded copies. */
  const offlineEntries = useCallback((ids: string[]) => ids
    .filter(id => online || !!localCopy(id)?.audio)
    .flatMap(id => (snapshot[id] ? [entryFromOffline(snapshot[id]!)] : [])), [online, snapshot]);

  async function wholeResult(): Promise<PlayEntry[]> {
    if (offlineResult) return offlineEntries(offlineResult.ids);
    if (!pages.hasMore) return entriesFor(pages.items.map(item => item.id), loaded);
    const ids = await resultIds(pages.body).catch(() => pages.items.map(item => item.id));
    return entriesFor(ids, loaded);
  }
  async function playAll(shuffle: boolean) {
    const list = await wholeResult();
    if (!list.length) { toast(online ? "Нечего играть" : "Нет сети: среди найденных нет скачанных записей"); return; }
    if (shuffle) shuffleEntries(list); else playEntries(list, 0);
  }

  const latest = useRef({ selecting, offlineResult, pages, loaded, online, offlineEntries, snapshot });
  latest.current = { selecting, offlineResult, pages, loaded, online, offlineEntries, snapshot };
  const toggle = useCallback((id: string) => {
    setSelected(old => (old.includes(id) ? old.filter(other => other !== id) : [...old, id]));
  }, []);
  const onPress = useCallback((id: string) => {
    const s = latest.current;
    if (s.selecting) { toggle(id); return; }
    if (s.offlineResult) {
      if (!s.online && !localCopy(id)?.audio) { toast("Нет сети: запись не скачана"); return; }
      const list = s.offlineEntries(s.offlineResult.ids);
      playEntries(list, Math.max(0, list.findIndex(entry => entry.id === id)));
      return;
    }
    const items = s.pages.items;
    const index = items.findIndex(item => item.id === id);
    if (index < 0) return;
    const body = s.pages.body;
    playResult(items, index, s.pages.hasMore ? () => resultIds(body) : undefined);
  }, [toggle]);
  const onLongPress = useCallback((id: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    toggle(id);
  }, [toggle]);
  const [menuItem, setMenuItem] = useState<ItemDto | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const onMenu = useCallback((id: string) => {
    const s = latest.current;
    const item = s.loaded.get(id) ?? (s.snapshot[id] ? itemFromOffline(s.snapshot[id]!) : null);
    if (!item) return;
    setMenuItem(item);
    setMenuOpen(true);
  }, []);

  async function selectAll() {
    setSelectingAll(true);
    try {
      const ids = offlineResult ? offlineResult.ids
        : pages.hasMore ? await resultIds(pages.body).catch(() => pages.items.map(item => item.id))
        : pages.items.map(item => item.id);
      const all = ids.every(id => selectedSet.has(id));
      setSelected(old => (all ? old.filter(id => !ids.includes(id)) : [...new Set([...old, ...ids])]));
    } finally {
      setSelectingAll(false);
    }
  }

  // ---------------------------------------------------------------- browse view
  const source = currentSource(search, catalog);
  const sections = useMemo(() => (view === "browse"
    ? sourceChildren(catalog, source?.id ?? "", counts).filter(tag => !counts || counts[tag.id]) : []), [view, catalog, source?.id, counts]);
  const sectionKey = sections.map(tag => tag.id).join(",");
  const covers = useQuery({
    queryKey: ["hibiki", "library", "section-covers", sectionKey],
    queryFn: () => sectionCovers(sectionKey.split(",")),
    enabled: fromServer && view === "browse" && !!sectionKey,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const openSection = useCallback((id: string) => setSearch(current => withSource(current, catalog, id)), [setSearch, catalog]);

  // ---------------------------------------------------------------- sheets
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const change = useCallback((next: (current: LibrarySearch) => LibrarySearch) => setSearch(next), [setSearch]);

  // ---------------------------------------------------------------- header
  const [headerHeight, setHeaderHeight] = useState(0);
  const subtitle = !online ? `Офлайн · снимок из ${snapshotOrder.length.toLocaleString("ru-RU")} ${plural(snapshotOrder.length, "записи", "записей", "записей")}`
    : serverRefused ? "Список из снимка на телефоне"
    : `${(libraryTotal.current || snapshotOrder.length).toLocaleString("ru-RU")} ${mediaWord(libraryTotal.current || snapshotOrder.length)} · ${catalog.active.length.toLocaleString("ru-RU")} ${plural(catalog.active.length, "тег", "тега", "тегов")}`;
  const note = online && serverRefused
    ? serverRefused.code === "NETWORK" ? "Нет связи с сервером — показан снимок медиатеки на телефоне." : `Сервер не отдал выдачу (${serverRefused.message}) — показан снимок на телефоне.`
    : undefined;
  const header = (
    <View onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)} style={styles.header}>
      {selecting
        ? <SelectionTop count={selected.length} selectingAll={selectingAll} onSelectAll={() => void selectAll()} onClear={() => setSelected([])} />
        : <TitleBar subtitle={subtitle} canEdit={canEdit} snapshotIds={snapshotOrder} />}
      <SearchBar search={search} onChange={change} catalog={catalog} counts={counts} onFilters={() => setFiltersOpen(true)} onSort={() => setSortOpen(true)} />
      <SourceTabs search={search} onChange={change} catalog={catalog} counts={counts} total={total} view={view} onView={setView} />
      <SourceTrail search={search} onChange={change} catalog={catalog} counts={counts} />
      <ActiveFilters search={search} onChange={change} catalog={catalog} />
      {view === "list" ? (
        <ResultsBar search={search} onChange={change} total={total} loading={pages.stale || pages.loading} note={note}
          onPlay={() => void playAll(false)} onShuffle={() => void playAll(true)} />
      ) : note ? <Text variant="small" style={{ color: colors.warn }}>{note}</Text> : null}
    </View>
  );

  const refreshing = fromServer && pages.refreshing;
  const onRefresh = () => {
    setServerRefused(null);
    if (fromServer) void pages.refetch();
  };

  const renderRow = useCallback(({ item }: { item: Entry }) => (
    <LibraryRow row={item.row} selected={selectedSet.has(item.id)} selecting={selecting} onPress={onPress} onLongPress={onLongPress} onMenu={onMenu} />
  ), [selectedSet, selecting, onPress, onLongPress, onMenu]);
  const getItemLayout = useCallback((_: ArrayLike<Entry> | null | undefined, index: number) =>
    ({ length: ROW_HEIGHT, offset: headerHeight + ROW_HEIGHT * index, index }), [headerHeight]);

  const empty = (() => {
    if (fromServer && pages.loading) return <View style={{ paddingHorizontal: space.lg, gap: 14, paddingTop: space.sm }}>
      {Array.from({ length: 8 }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
          <Skeleton width={48} height={48} />
          <View style={{ flex: 1, gap: 6 }}><Skeleton width={`${48 + (index * 37) % 36}%`} height={14} /><Skeleton width="30%" height={11} /></View>
        </View>
      ))}
    </View>;
    if (fromServer && pages.error && !fallsBackToSnapshot(pages.error)) {
      return <Empty title="Не удалось загрузить медиатеку" text={(pages.error as Error).message}
        action={<Button icon={RefreshCw} label="Повторить" onPress={() => void pages.refetch()} />} />;
    }
    if (search.sort === "recent") return <Empty title="Среди найденных треков пока нет прослушанных" text="Измените условия поиска или сбросьте фильтры." />;
    if (!hasAnyFilter(search) && (fromServer ? true : !snapshotOrder.length)) {
      return <Empty title={fromServer ? "Начнём вашу коллекцию" : "Снимок медиатеки пуст"}
        text={fromServer ? "Загрузите любимые аудио и видео или добавьте ссылку с YouTube." : "Медиатека сохранится на телефоне после первой синхронизации с сервером."}
        action={fromServer && canEdit ? <Button kind="primary" icon={Plus} label="Добавить медиа" onPress={() => router.push("/import")} /> : undefined} />;
    }
    return <Empty title="Ничего не найдено" text="Измените условия поиска или сбросьте фильтры." />;
  })();

  const footer = fromServer && view === "list" ? (
    pages.fetchingMore ? <View style={styles.footer}><ActivityIndicator color={colors.accent} /><Text variant="small">Загружаем записи…</Text></View>
    : pages.error && entries.length && !fallsBackToSnapshot(pages.error)
      ? <View style={styles.footer}><Text variant="small">{(pages.error as Error).message}</Text>
          <Button compact label="Повторить загрузку" onPress={() => void pages.refetch()} /></View>
      : null
  ) : null;

  const tileWidth = Math.floor((width - space.lg * 2 - space.md) / 2);
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.pop} />;
  return (
    <Screen style={{ paddingTop: insets.top }}>
      {view === "browse" ? (
        <FlatList
          key="browse"
          data={sections}
          numColumns={2}
          keyExtractor={tag => tag.id}
          columnWrapperStyle={{ gap: space.md, paddingHorizontal: space.lg }}
          ListHeaderComponent={header}
          renderItem={({ item }: { item: CatalogTag }) => (
            <BrowseTile tag={item} width={tileWidth} count={counts?.[item.id] ?? 0} cover={covers.data?.[item.id]}
              sections={catalog.children.get(item.id)?.length ?? 0} onPress={openSection} />
          )}
          ListEmptyComponent={
            <Empty title={source ? `Внутри «${source.name}» нет разделов.` : "Источники ещё не размечены."}
              action={<Button label="Показать записи" onPress={() => setView("list")} />} />
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={refresh}
        />
      ) : (
        <FlatList
          key="list"
          data={entries}
          keyExtractor={entry => entry.id}
          renderItem={renderRow}
          getItemLayout={getItemLayout}
          extraData={selectedSet}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={footer ?? undefined}
          onEndReached={pages.more}
          onEndReachedThreshold={1.5}
          initialNumToRender={14}
          maxToRenderPerBatch={20}
          windowSize={11}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={refresh}
          contentContainerStyle={{ paddingBottom: selecting ? 96 : space.xl }}
        />
      )}
      {selecting ? (
        <View style={styles.selectionBar}>
          <SelectionBar ids={selected} loaded={loaded} onDone={() => setSelected([])} />
        </View>
      ) : null}
      <FilterSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} search={search} onChange={change} catalog={catalog}
        counts={counts} audioCounts={audioCounts} offline={!fromServer} />
      <SortSheet visible={sortOpen} onClose={() => setSortOpen(false)} search={search} onChange={change} offline={!fromServer} />
      <ItemActionsSheet visible={menuOpen} onClose={() => setMenuOpen(false)} item={menuItem}
        context={{ onSelect: () => { if (menuItem) toggle(menuItem.id); } }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, gap: space.md },
  footer: { alignItems: "center", gap: space.sm, paddingVertical: space.lg },
  selectionBar: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
