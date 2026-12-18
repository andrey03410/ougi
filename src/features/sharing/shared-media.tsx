import { useMutation, useQuery } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { Check, FilePlus2, Pause, Play, Trash2 } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto, ShareKind, SharedViewDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOnline } from "@/lib/offline";
import { playEntries, toggle, useCurrent, usePlayer } from "@/lib/player";
import { queryClient } from "@/lib/query";
import { ItemRow } from "@/features/common/item-row";
import { ErrorState, Hint, NeedNetwork } from "@/features/settings/ui";
import { Button, Cover, Empty, IconButton, Skeleton, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { entryFromShared, isClosedShare, orderedSharedItems, rowFromShared, sharedCount, sharedUnavailableReason, sharingKeys } from "./model";

const ROW = 68;

/**
 * The site's SharedMediaPage: a record or playlist opened by link (/share/:token) or a saved shared
 * playlist (/shared-playlists/:id) — listen, add to the library, remove a saved playlist.
 */
export function SharedMedia({ path, saved }: { path: string; saved?: boolean }) {
  const online = useOnline();
  const canEdit = useCanEdit();
  const view = useQuery({
    queryKey: sharingKeys.view(path),
    queryFn: ({ signal }) => api<SharedViewDto>(path, "GET", undefined, signal),
    enabled: online,
    refetchInterval: 30_000,
    retry: (count, error) => !isClosedShare(error) && count < 2,
  });
  const data = view.data;
  const closed = isClosedShare(view.error);
  const available = !closed && data ? data : undefined;
  const positions = useMemo(() => (available ? orderedSharedItems(available) : []), [available]);
  const current = useCurrent();
  const playing = usePlayer(s => s.playing);
  const [actionError, setActionError] = useState("");
  const [starting, setStarting] = useState<string>();
  const [savedId, setSavedId] = useState<string>();
  const [savedItems, setSavedItems] = useState(new Set<string>());
  const request = useRef(0);

  const singleItemId = data?.kind === "item" ? data.items[0]?.id : undefined;
  const singlePlaying = !!singleItemId && playing && current?.id === singleItemId;
  const alreadySaved = savedId ?? data?.savedId;
  const savedPlaylistId = data?.kind === "playlist" ? alreadySaved : undefined;
  const cover = available?.items.map(item => item.sources.find(s => s.thumbnail)?.thumbnail).find(Boolean);

  const play = useCallback(async (itemId?: string) => {
    if (itemId && current?.id === itemId) { toggle(); return; }
    const sequence = ++request.current;
    setStarting(itemId ?? "collection");
    setActionError("");
    try {
      // Re-read the access path first: the owner may have closed records since the page opened.
      const fresh = await api<SharedViewDto>(path);
      queryClient.setQueryData(sharingKeys.view(path), fresh);
      if (sequence !== request.current) return;
      const items = orderedSharedItems(fresh).filter((item): item is ItemDto => item !== null && !sharedUnavailableReason(item));
      const index = itemId ? items.findIndex(item => item.id === itemId) : 0;
      if (!items.length || index < 0) {
        setActionError(itemId ? "Доступ к записи закрыт" : "В подборке сейчас нет доступных записей");
        return;
      }
      playEntries(items.map(entryFromShared), index);
    } catch (failure) {
      if (sequence !== request.current) return;
      if (isClosedShare(failure)) void view.refetch();
      setActionError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (sequence === request.current) setStarting(undefined);
    }
  }, [current?.id, path, view]);

  const save = useMutation({
    mutationFn: (itemId?: string) => api<{ id: string; kind: ShareKind }>(`${path}/save`, "POST", itemId ? { itemId } : {}),
    onSuccess: (result, itemId) => {
      if (itemId) setSavedItems(previous => new Set(previous).add(itemId));
      else setSavedId(result.id);
      toast(result.kind === "item" ? "Добавлено в медиатеку" : "Плейлист сохранён");
      void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
    },
    onError: failure => {
      setActionError(failure.message);
      if (isClosedShare(failure)) void view.refetch();
    },
  });

  const remove = useMutation({
    mutationFn: () => api(path, "DELETE"),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
      if (router.canGoBack()) router.back(); else router.replace("/playlists");
    },
    onError: toastError,
  });
  async function askRemove() {
    if (await confirm("Убрать сохранённый плейлист?", "Отдельно добавленные записи останутся в медиатеке.", "Убрать")) remove.mutate();
  }

  const title = data?.title ?? (closed ? "Доступ закрыт" : saved ? "Плейлист" : "По ссылке");
  const canPlay = !!available?.items.some(item => !sharedUnavailableReason(item));

  const header = (
    <View style={{ padding: space.lg, gap: space.md }}>
      <View style={{ flexDirection: "row", gap: space.lg, alignItems: "center" }}>
        <Cover uri={cover ?? null} seed={title} size={112} rounded={18} dimmed={closed} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text variant="caption">{saved ? "ОБЩИЙ ПЛЕЙЛИСТ" : data?.kind === "item" ? "ЗАПИСЬ ПО ССЫЛКЕ" : "ПО ССЫЛКЕ"}</Text>
          <Text variant="title" numberOfLines={3}>{title}</Text>
          {data ? <Text variant="small">Поделился {data.sharedBy}{saved && !closed ? " · Состав обновляется автоматически" : ""}</Text> : null}
          {closed ? <Text variant="small">{data ? "Доступ закрыт" : "Ссылка больше не действует."}</Text> : null}
          {available?.kind === "playlist" ? <Text variant="small">{sharedCount(available.trackCount, available.totalCount)}</Text> : null}
        </View>
      </View>
      {available ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <Button label={singlePlaying ? "Приостановить" : "Воспроизвести"} icon={singlePlaying ? Pause : Play} kind="primary"
            busy={starting === "collection" || (!!singleItemId && starting === singleItemId)} disabled={!canPlay}
            onPress={() => void play(singleItemId)} />
          {!saved ? (!alreadySaved ? (
            <Button label={save.isPending && save.variables === undefined ? "Добавляем…" : "Добавить в медиатеку"} icon={FilePlus2}
              disabled={!canEdit || save.isPending} onPress={() => save.mutate(undefined)} />
          ) : savedPlaylistId ? (
            <Button label="Открыть сохранённый плейлист" icon={Check}
              onPress={() => router.push({ pathname: "/shared-playlists/[id]", params: { id: savedPlaylistId } })} />
          ) : <Button label="Добавлено в медиатеку" icon={Check} kind="ghost" disabled />) : null}
        </View>
      ) : null}
      {saved ? (
        <Button label="Убрать из плейлистов" icon={Trash2} kind="danger" busy={remove.isPending} disabled={!canEdit}
          style={{ alignSelf: "flex-start" }} onPress={() => void askRemove()} />
      ) : null}
      {data?.kind === "item" && data.items[0] && sharedUnavailableReason(data.items[0]) ? (
        <Hint tone="warn">{sharedUnavailableReason(data.items[0])}</Hint>
      ) : null}
      {actionError ? <Hint tone="err">{actionError}</Hint> : null}
      {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
      {available?.kind === "playlist" && positions.length > 0 && !available.trackCount ? (
        <Hint>Все записи в подборке закрыты для прослушивания, поэтому очередь пока пуста.</Hint>
      ) : null}
    </View>
  );

  if (!online && !data) return <><Stack.Screen options={{ title: saved ? "Плейлист" : "По ссылке" }} /><NeedNetwork /></>;
  return (
    <>
      <Stack.Screen options={{ title: saved ? "Плейлист" : "По ссылке" }} />
      {view.isLoading ? (
        <View style={{ padding: space.lg, gap: space.md }}>
          <Skeleton height={112} width={112} />
          <Skeleton height={24} width="70%" />
          <Skeleton height={44} />
        </View>
      ) : view.error && !closed ? (
        <ErrorState error={view.error} onRetry={() => void view.refetch()} />
      ) : (
        <FlatList
          data={available?.kind === "playlist" ? positions : []}
          keyExtractor={(item, index) => item?.id ?? `closed-${index}`}
          getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })}
          ListHeaderComponent={header}
          contentContainerStyle={{ paddingBottom: space.xxl * 2 }}
          refreshControl={<RefreshControl refreshing={view.isRefetching} onRefresh={() => void view.refetch()}
            tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.pop} />}
          renderItem={({ item, index }) => {
            if (!item) return (
              <View style={{ height: ROW, paddingHorizontal: space.lg, flexDirection: "row", alignItems: "center", gap: space.md, opacity: 0.5 }}>
                <Text variant="small" style={{ width: 48, textAlign: "center" }}>{index + 1}</Text>
                <Text variant="small">Запись недоступна</Text>
              </View>
            );
            const reason = sharedUnavailableReason(item);
            const added = savedItems.has(item.id);
            return (
              <ItemRow
                item={{ ...rowFromShared(item, data?.sharedBy ?? ""), ...(reason ? { subtitle: reason } : {}) }}
                index={index}
                onPress={reason ? () => toast(reason) : () => void play(item.id)}
                right={item.shared?.delegated ? null : added ? (
                  <Check size={18} color={colors.ok} accessibilityLabel="Добавлено" />
                ) : (
                  <IconButton icon={FilePlus2} label={`Добавить в медиатеку: ${item.title}`} size={20}
                    disabled={!canEdit || save.isPending} onPress={() => save.mutate(item.id)} />
                )}
              />
            );
          }}
          ListEmptyComponent={available?.kind === "playlist" ? <Empty title="В плейлисте пока нет записей" /> : undefined}
        />
      )}
    </>
  );
}
