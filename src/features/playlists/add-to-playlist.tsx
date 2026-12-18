import { router } from "expo-router";
import { ListMusic, Plus, Search } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { mediaWord } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { Button, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { toast, toastError } from "@/ui/toast";
import { colors, fonts, radius, space } from "@/ui/theme";
import { addToPlaylist, createManual, useCatalog } from "./api";
import { OFFLINE_HINT } from "./catalog-actions";
import { PlaylistCover } from "./cover";
import { matchesSearch } from "./model";

/** Adds records to a manual playlist or creates one from them (site: «Создать плейлист» from a selection). */
export function AddToPlaylistSheet({ visible, onClose, itemIds }: { visible: boolean; onClose: () => void; itemIds: string[] }) {
  const canEdit = useCanEdit();
  const catalog = useCatalog();
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const manual = useMemo(() => (catalog.data?.playlists ?? [])
    .filter(p => p.manual && !p.youtubeLinked && matchesSearch(query, p.title, p.description)), [catalog.data, query]);
  const count = `${itemIds.length} ${mediaWord(itemIds.length)}`;

  function close() {
    setQuery("");
    setTitle("");
    onClose();
  }

  async function add(id: string, name: string) {
    setBusy(id);
    try {
      const added = await addToPlaylist(id, itemIds);
      close();
      toast(added ? `Добавлено в «${name}»: ${added} ${mediaWord(added)}` : `Уже в плейлисте «${name}»`, {
        action: { label: "Открыть", run: () => router.push({ pathname: "/playlist/[id]", params: { id } }) },
      });
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    setBusy("new");
    try {
      const saved = await createManual(title.trim(), itemIds);
      close();
      toast("Плейлист создан", { action: { label: "Открыть", run: () => router.push({ pathname: "/playlist/[id]", params: { id: saved.id } }) } });
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet visible={visible} onClose={close} title={`В плейлист · ${count}`} scroll={false} full>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <Text variant="caption">НОВЫЙ ПЛЕЙЛИСТ</Text>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <TextInput value={title} onChangeText={setTitle} placeholder="Например, Для тихого вечера" placeholderTextColor={colors.text4}
            maxLength={200} style={[styles.input, styles.box, { flex: 1 }]} selectionColor={colors.accent} editable={canEdit}
            accessibilityLabel="Название нового плейлиста" />
          <Button kind="primary" icon={Plus} label="Создать" busy={busy === "new"} disabled={!canEdit || !title.trim() || !!busy}
            onPress={() => void create()} />
        </View>
        {!canEdit ? <Text variant="small">{OFFLINE_HINT}</Text> : null}
        <Text variant="caption" style={{ marginTop: space.sm }}>ВАШИ ПЛЕЙЛИСТЫ</Text>
        {(catalog.data?.playlists.length ?? 0) > 8 ? (
          <View style={[styles.box, { flexDirection: "row", alignItems: "center", gap: space.sm }]}>
            <Search size={16} color={colors.text3} />
            <TextInput value={query} onChangeText={setQuery} placeholder="Найти плейлист…" placeholderTextColor={colors.text4}
              style={[styles.input, { flex: 1 }]} selectionColor={colors.accent} accessibilityLabel="Найти плейлист" />
          </View>
        ) : null}
      </View>
      <FlatList
        style={{ flex: 1 }}
        data={manual}
        keyExtractor={p => p.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: space.sm }}
        renderItem={({ item: p }) => (
          <Pressable disabled={!canEdit || !!busy} onPress={() => void add(p.id, p.title)} accessibilityRole="button"
            accessibilityLabel={`Добавить в «${p.title}»`}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.s1 }, !canEdit && { opacity: 0.45 }]}>
            <PlaylistCover id={p.id} title={p.title} uri={p.coverUrls?.[0]} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="bodyStrong" numberOfLines={1}>{p.title}</Text>
              <Text variant="small">{p.trackCount === null ? "—" : `${p.trackCount} ${mediaWord(p.trackCount)}`}</Text>
            </View>
            {busy === p.id ? <ActivityIndicator color={colors.accent} /> : <ListMusic size={18} color={colors.text3} />}
          </Pressable>
        )}
        ListEmptyComponent={catalog.isPending ? <ActivityIndicator color={colors.accent} style={{ margin: space.lg }} /> : (
          <Text variant="small" style={{ padding: space.lg }}>
            {catalog.isError ? "Не удалось загрузить плейлисты." : query ? "Плейлист не найден." : "Плейлистов из выбранных записей пока нет — создайте новый."}
          </Text>
        )}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, backgroundColor: colors.s2, paddingHorizontal: space.md, minHeight: 44 },
  input: { color: colors.text, fontFamily: fonts.regular, fontSize: 16, minHeight: 44 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, minHeight: 60 },
});
