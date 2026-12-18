import { router } from "expo-router";
import { Plus, Search, X } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PlaylistSummaryDto, SavedSharedPlaylistDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOffline } from "@/lib/offline";
import { useCatalog, useNotes, useSavedShared, isOfflineError } from "@/features/playlists/api";
import { PlaylistCard, SavedSharedCard } from "@/features/playlists/card";
import { CatalogActions, OFFLINE_HINT } from "@/features/playlists/catalog-actions";
import { matchesSearch } from "@/features/playlists/model";
import { playPlaylist } from "@/features/playlists/play";
import { Button, Empty, IconButton, Skeleton, Text } from "@/ui/primitives";
import { toast, toastError } from "@/ui/toast";
import { colors, fonts, radius, space } from "@/ui/theme";

type Cell = { kind: "own"; playlist: PlaylistSummaryDto } | { kind: "saved"; playlist: SavedSharedPlaylistDto };

/** Offline catalog from the last snapshot: titles and orders of every playlist. */
function useOfflinePlaylists(): PlaylistSummaryDto[] {
  const titles = useOffline(s => s.playlistTitles);
  const ids = useOffline(s => s.playlistIds);
  return useMemo(() => Object.entries(titles).map(([id, title]) => ({
    id, title, description: "", revision: 0, createdAt: "", updatedAt: "", manual: true, trackCount: ids[id]?.length ?? null,
  })), [titles, ids]);
}

export default function PlaylistsTab() {
  const online = useOffline(s => s.online);
  const canEdit = useCanEdit();
  const catalog = useCatalog();
  const saved = useSavedShared();
  const notes = useNotes(online);
  const offlineList = useOfflinePlaylists();
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState<PlaylistSummaryDto | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const cellWidth = Math.floor((Math.min(width, 640) - space.lg * 3) / 2);

  const useSnapshot = !online || (catalog.isError && isOfflineError(catalog.error));
  const own = useSnapshot ? (catalog.data?.playlists ?? offlineList) : catalog.data?.playlists;
  const cells: Cell[] = useMemo(() => {
    const noteOf = (id: string) => notes.data?.playlist[id];
    const mine = (own ?? []).filter(p => matchesSearch(query, p.title, p.description, noteOf(p.id)))
      .map(p => ({ kind: "own" as const, playlist: p }));
    const shared = (online ? saved.data ?? [] : []).filter(p => matchesSearch(query, p.title, p.sharedBy))
      .map(p => ({ kind: "saved" as const, playlist: p }));
    return [...mine, ...shared];
  }, [own, saved.data, notes.data, query, online]);

  const play = useCallback(async (p: PlaylistSummaryDto, shuffle: boolean) => {
    setPending(p.id);
    try {
      const count = await playPlaylist(p.id, { shuffle });
      if (!count) toast(online ? "В плейлисте нет записей, доступных для прослушивания." : "В этом плейлисте нет скачанных записей");
    } catch (error) {
      toastError(error);
    } finally {
      setPending(null);
    }
  }, [online]);

  const refresh = () => Promise.all([catalog.refetch(), online ? saved.refetch() : null, online ? notes.refetch() : null]);
  const loading = !own && catalog.isPending && !useSnapshot;

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View style={styles.head}>
        <Text variant="hero" style={{ flex: 1 }}>Плейлисты</Text>
        <Button kind="primary" compact icon={Plus} label="Создать" disabled={!canEdit}
          onPress={() => router.push("/playlist/edit")} accessibilityHint={canEdit ? undefined : OFFLINE_HINT} />
      </View>
      <View style={styles.searchRow}>
        <Search size={18} color={colors.text3} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Поиск по названию и заметкам…" placeholderTextColor={colors.text4}
          style={styles.search} selectionColor={colors.accent} accessibilityLabel="Поиск плейлистов" returnKeyType="search" />
        {query ? <IconButton icon={X} label="Очистить поиск" size={18} onPress={() => setQuery("")} /> : null}
      </View>
      {!canEdit ? <Text variant="small" style={styles.hint}>Без сети — только скачанное. {OFFLINE_HINT}.</Text> : null}
      {loading ? (
        <View style={styles.grid}>
          {Array.from({ length: 4 }, (_, i) => (
            <View key={i} style={{ width: cellWidth, gap: 8 }}>
              <Skeleton width={cellWidth} height={cellWidth} style={{ borderRadius: radius.lg }} />
              <Skeleton width={cellWidth * 0.7} height={16} />
            </View>
          ))}
        </View>
      ) : catalog.isError && !useSnapshot && !own ? (
        <Empty title="Не удалось загрузить плейлисты" text={catalog.error instanceof Error ? catalog.error.message : undefined}
          action={<Button label="Повторить" onPress={() => void catalog.refetch()} />} />
      ) : (
        <FlatList
          data={cells}
          keyExtractor={c => `${c.kind}:${c.playlist.id}`}
          numColumns={2}
          columnWrapperStyle={{ gap: space.lg, paddingHorizontal: space.lg }}
          contentContainerStyle={{ gap: space.xl, paddingTop: space.sm, paddingBottom: space.xxl }}
          refreshControl={<RefreshControl refreshing={catalog.isRefetching} onRefresh={() => void refresh()} tintColor={colors.accent} colors={[colors.accent]} />}
          ListHeaderComponent={cells.length ? <Text variant="caption" style={{ paddingHorizontal: space.lg }}>НАЙДЕНО {cells.length}</Text> : undefined}
          ListEmptyComponent={query
            ? <Empty title="Плейлист не найден" text="Измените запрос или очистите поиск." />
            : <Empty title="Здесь будут ваши плейлисты" text={online ? "Соберите плейлист из записей или задайте правила подбора." : "Плейлисты появятся после синхронизации с сетью."} />}
          renderItem={({ item: c }) => c.kind === "own" ? (
            <PlaylistCard playlist={c.playlist} width={cellWidth} busy={pending === c.playlist.id}
              hasNote={!!notes.data?.playlist[c.playlist.id]}
              onOpen={() => router.push({ pathname: "/playlist/[id]", params: { id: c.playlist.id } })}
              onPlay={() => void play(c.playlist, false)} onMore={() => setMenu(c.playlist)} />
          ) : (
            <SavedSharedCard playlist={c.playlist} width={cellWidth}
              onOpen={() => router.push({ pathname: "/shared-playlists/[id]", params: { id: c.playlist.id } })} />
          )}
        />
      )}
      {saved.isError && online ? <Text variant="small" style={[styles.hint, { color: colors.danger }]}>
        Сохранённые общие плейлисты не загрузились: {saved.error instanceof Error ? saved.error.message : ""}</Text> : null}
      <CatalogActions playlist={menu} onClose={() => setMenu(null)} onPlay={(p, shuffle) => void play(p, shuffle)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, gap: space.md },
  searchRow: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.lg, marginBottom: space.md,
    paddingLeft: space.md, borderRadius: radius.md, backgroundColor: colors.s2, minHeight: 44 },
  search: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 16, minHeight: 44 },
  hint: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.lg, paddingHorizontal: space.lg },
});
