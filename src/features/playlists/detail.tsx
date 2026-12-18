import { useQuery } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Info, RefreshCw } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { ApiError } from "@/lib/api";
import { useCanEdit, useOffline } from "@/lib/offline";
import { toggle, toggleShuffle, usePlayer } from "@/lib/player";
import { ItemRow, type RowItem } from "@/features/common/item-row";
import { rowFromItem, rowFromOffline } from "@/features/common/rows";
import { ItemActionsSheet } from "@/features/library/item-actions";
import { ShareSheet } from "@/features/sharing/share-sheet";
import { Button, Empty, IconButton, Row, Skeleton, Text } from "@/ui/primitives";
import { toast, toastError } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { fetchDetail, fetchRows, isOfflineError, keys, savePlaylist, useCatalog, useNotes, type Detail } from "./api";
import { OFFLINE_HINT } from "./catalog-actions";
import { DetailHeader, type HeaderModel } from "./detail-header";
import { ExclusionsSheet, ExportSheet, MoreSheet, NoteSheet, ReasonsSheet } from "./detail-sheets";
import { isManual, moved, ruleDescription, withOrder, withoutItems } from "./model";
import { playPlaylist } from "./play";

const ROW = 68;
type Entry = { row: RowItem; item?: ItemDto };

/** Playlist page (site PlaylistRoute / PlaylistPage). */
export function PlaylistDetailScreen({ id }: { id: string }) {
  const online = useOffline(s => s.online);
  const canEdit = useCanEdit();
  const offlineIds = useOffline(s => s.playlistIds[id]);
  const offlineTitle = useOffline(s => s.playlistTitles[id]);
  const snapshot = useOffline(s => s.snapshot);
  const catalog = useCatalog();
  const notes = useNotes(online);
  const query = useQuery({
    queryKey: keys.detail(id), queryFn: ({ signal }) => fetchDetail(id, 50, signal), enabled: online, retry: 1,
  });
  const detail = query.data;
  const refetch = query.refetch;
  // Extra pages and optimistic order on top of the last answer.
  const [view, setView] = useState<{ base: Detail; ids: string[]; items: ItemDto[] }>();
  const current = useMemo(() => (detail && view?.base === detail ? view : detail ? { base: detail, ids: detail.ids, items: detail.items } : undefined),
    [detail, view]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [reorderOn, setReorder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<"play" | "shuffle" | null>(null);
  const [sheet, setSheet] = useState<"more" | "share" | "note" | "export" | "excluded" | null>(null);
  const [actions, setActions] = useState<ItemDto | null>(null);
  const [why, setWhy] = useState<{ title: string; reasons: string[] } | null>(null);
  const playingHere = usePlayer(s => s.playlistId === id && s.index >= 0);
  const shuffled = usePlayer(s => s.shuffle);
  const currentId = usePlayer(s => s.entries[s.index]?.id);

  // History rules change the composition at a known moment (validUntil).
  useEffect(() => {
    if (detail?.refreshIn == null) return;
    const timer = setTimeout(() => void refetch(), Math.min(Math.max(0, detail.refreshIn), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [detail, refetch]);

  const useSnapshot = !online || (!detail && query.isError && isOfflineError(query.error));
  const notFound = query.error instanceof ApiError && query.error.status === 404;
  const playlist = detail?.playlist;
  const card = catalog.data?.playlists.find(p => p.id === id);
  const manual = playlist ? isManual(playlist.definition) : card?.manual ?? true;
  const editable = canEdit && !!playlist;
  const reorder = reorderOn && editable;

  const entries: Entry[] = useMemo(() => {
    if (useSnapshot || !current) return (offlineIds ?? []).flatMap(x => snapshot[x] ? [{ row: rowFromOffline(snapshot[x]!) }] : []);
    return current.items.map(item => ({ row: rowFromItem(item), item }));
  }, [useSnapshot, current, offlineIds, snapshot]);
  const ids = useSnapshot ? offlineIds ?? [] : current?.ids ?? [];
  const hasMore = !useSnapshot && !!current && current.items.length < current.ids.length;

  const header: HeaderModel = {
    id, title: playlist?.title ?? card?.title ?? offlineTitle ?? "Плейлист", description: playlist?.description,
    cover: detail?.cover ?? card?.coverUrls?.[0], manual, youtubeLinked: playlist?.youtubeLinked ?? card?.youtubeLinked,
    rules: playlist && !manual && !playlist.youtubeLinked
      ? ruleDescription(playlist.definition.rule, { tags: catalog.data?.tags ?? [], playlists: catalog.data?.playlists ?? [] }) : undefined,
    total: useSnapshot ? ids.length : detail?.total ?? card?.trackCount ?? null,
    duration: useSnapshot ? ids.reduce((sum, x) => sum + (snapshot[x]?.duration ?? 0), 0) : detail?.duration ?? null,
    ids, note: notes.data?.playlist[id],
  };

  const loadMore = useCallback(async () => {
    if (!current || !hasMore || loadingMore || moreError) return;
    setLoadingMore(true);
    try {
      const page = await fetchRows(id, { ...current.base, items: current.items });
      if (!page) { await refetch(); return; }
      setView({ base: current.base, ids: current.ids, items: [...current.items, ...page] });
    } catch (error) {
      setMoreError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingMore(false);
    }
  }, [current, hasMore, loadingMore, moreError, id, refetch]);

  async function play(shuffle: boolean, startId?: string) {
    if (!startId) setBusy(shuffle ? "shuffle" : "play");
    try {
      const count = await playPlaylist(id, { shuffle, startId, ids: useSnapshot ? undefined : ids, items: current?.items });
      if (!count) toast(online ? "В плейлисте нет записей, доступных для прослушивания." : "В этом плейлисте нет скачанных записей");
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(null);
    }
  }

  function onShuffle() {
    if (playingHere) toggleShuffle();
    else void play(true);
  }

  async function move(index: number, direction: -1 | 1) {
    if (!current || !playlist || saving) return;
    const to = index + direction;
    if (to < 0 || to >= current.items.length) return;
    const nextIds = moved(current.ids, index, to);
    const nextItems = moved(current.items, index, to);
    const before = current;
    setView({ base: current.base, ids: nextIds, items: nextItems });
    setSaving(true);
    try {
      await savePlaylist({ title: playlist.title, description: playlist.description, definition: withOrder(playlist.definition, nextIds) }, id);
    } catch (error) {
      setView(before);
      toastError(error);
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(item: ItemDto) {
    if (!playlist) return;
    const original = playlist.definition;
    try {
      await savePlaylist({ title: playlist.title, description: playlist.description, definition: withoutItems(original, [item.id]) }, id);
      toast(`«${item.title}» убрана из плейлиста`, { action: { label: "Вернуть", run: () => {
        void savePlaylist({ title: playlist.title, description: playlist.description, definition: original }, id).catch(toastError);
      } } });
    } catch (error) {
      toastError(error);
    }
  }

  const renderItem = ({ item: entry, index }: { item: Entry; index: number }) => {
    const reasons = detail?.reasons[entry.row.id];
    const right = reorder ? (
      <View style={{ flexDirection: "row" }}>
        <IconButton icon={ArrowUp} label="Выше" size={18} disabled={saving || index === 0} onPress={() => void move(index, -1)} />
        <IconButton icon={ArrowDown} label="Ниже" size={18} disabled={saving || index >= entries.length - 1} onPress={() => void move(index, 1)} />
      </View>
    ) : !manual && reasons?.length ? (
      <IconButton icon={Info} label="Почему в плейлисте" size={18} color={colors.text3}
        onPress={() => setWhy({ title: entry.row.title, reasons })} />
    ) : undefined;
    return (
      <ItemRow item={entry.row} index={index} right={right}
        onPress={reorder ? undefined : () => (currentId === entry.row.id && playingHere ? toggle() : void play(playingHere && shuffled, entry.row.id))}
        onLongPress={entry.item && !reorder ? () => setActions(entry.item!) : undefined} />
    );
  };

  if (notFound) {
    return (
      <>
        <Stack.Screen options={{ title: "Плейлист" }} />
        <Empty title="Плейлист не найден" text="Возможно, он был удалён. Остальные подборки остаются в медиатеке."
          action={<Button kind="primary" label="Все плейлисты" onPress={() => router.replace("/playlists")} />} />
      </>
    );
  }

  const failed = !useSnapshot && query.isError && !detail;
  const loading = !useSnapshot && !detail && query.isPending;
  const reorderable = !useSnapshot && !!playlist && !playlist.youtubeLinked && ids.length > 1;

  return (
    <>
      <Stack.Screen options={{ title: "Плейлист" }} />
      <FlatList
        data={loading || failed ? [] : entries}
        keyExtractor={e => e.row.id}
        renderItem={renderItem}
        getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={1.5}
        refreshControl={online ? <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
          tintColor={colors.accent} colors={[colors.accent]} /> : undefined}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingBottom: space.sm }}>
            <DetailHeader model={header} canEdit={editable} online={online} busy={busy} playingHere={playingHere} shuffled={shuffled}
              onPlay={() => void play(false)} onShuffle={onShuffle}
              onEdit={() => router.push({ pathname: "/playlist/edit", params: { id } })}
              onRules={() => router.push({ pathname: "/playlist/edit", params: { id } })}
              onShare={() => setSheet("share")} onMore={() => setSheet("more")} onNote={() => setSheet("note")} />
            {!canEdit ? <Text variant="small" style={styles.pad}>Без сети — только скачанное. {OFFLINE_HINT}.</Text> : null}
            {query.isError && detail ? <Text variant="small" style={[styles.pad, { color: colors.danger }]}>
              {query.error instanceof Error ? query.error.message : ""}</Text> : null}
            <View style={styles.section}>
              <Text variant="caption" style={{ flex: 1 }}>СОСТАВ ПЛЕЙЛИСТА {header.total ?? "…"}</Text>
              {reorderable ? (
                <Button compact kind={reorder ? "primary" : "ghost"} icon={reorder ? Check : ArrowUpDown} label={reorder ? "Готово" : "Порядок"}
                  disabled={!canEdit} onPress={() => setReorder(r => !r)} />
              ) : null}
              {online ? <IconButton icon={RefreshCw} label="Обновить состав" size={18} onPress={() => void query.refetch()} /> : null}
            </View>
            {reorder && hasMore ? <Text variant="small" style={styles.pad}>Переставлять можно загруженные записи; прокрутите ниже, чтобы загрузить остальные.</Text> : null}
          </View>
        }
        ListEmptyComponent={loading ? (
          <View style={{ gap: space.md, padding: space.lg }}>
            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={48} />)}
          </View>
        ) : failed ? (
          <Empty title="Не удалось загрузить плейлист" text={query.error instanceof Error ? query.error.message : undefined}
            action={<Button label="Повторить" onPress={() => void query.refetch()} />} />
        ) : (
          <Empty title="Пока здесь тихо"
            text={useSnapshot ? "Без сети видны записи из последней синхронизации." : "Добавьте записи вручную или настройте правила, чтобы собрать плейлист."}
            action={editable && !playlist?.youtubeLinked
              ? <Button kind="primary" label="Настроить состав" onPress={() => router.push({ pathname: "/playlist/edit", params: { id } })} /> : undefined} />
        )}
        ListFooterComponent={
          <View style={{ paddingBottom: space.xxl, gap: space.sm }}>
            {hasMore ? (
              <View style={styles.pad}>
                {moreError ? <Text variant="small" style={{ color: colors.danger }}>{moreError}</Text> : null}
                {loadingMore ? <ActivityIndicator color={colors.accent} /> :
                  <Button label="Показать ещё" onPress={() => { setMoreError(""); void loadMore(); }} />}
              </View>
            ) : null}
            {detail && detail.excludedCount > 0 && !useSnapshot ? (
              <Row title={`Не вошли в плейлист: ${detail.excludedCount}`} subtitle="Причины исключения" onPress={() => setSheet("excluded")} />
            ) : null}
          </View>
        }
      />
      <MoreSheet id={id} title={header.title} visible={sheet === "more"} onClose={() => setSheet(null)} canCopy={!!detail}
        onRefresh={() => void query.refetch()} onExport={() => setSheet("export")} />
      <ExportSheet id={id} title={header.title} visible={sheet === "export"} onClose={() => setSheet(null)} />
      <NoteSheet id={id} visible={sheet === "note"} saved={header.note ?? ""} onClose={() => setSheet(null)} />
      <ShareSheet visible={sheet === "share"} onClose={() => setSheet(null)} playlistId={id} title={header.title} />
      {detail ? <ExclusionsSheet id={id} visible={sheet === "excluded"} onClose={() => setSheet(null)} count={detail.excludedCount}
        inline={detail.excluded} version={`${detail.changeToken ?? ""}:${detail.total}`} /> : null}
      <ReasonsSheet title={why?.title} reasons={why?.reasons} onClose={() => setWhy(null)} />
      <ItemActionsSheet visible={!!actions} item={actions} onClose={() => setActions(null)}
        context={{ playlistId: id, onRemoveFromPlaylist: manual && editable && !playlist?.youtubeLinked && actions ? (() => { const item = actions; void removeItem(item); }) : undefined }} />
    </>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.lg },
  section: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm, paddingTop: space.sm },
});
