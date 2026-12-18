// Port of hibiki/apps/web/src/TagsPage.tsx for touch.
import { Stack, router } from "expo-router";
import Storage from "expo-sqlite/kv-store";
import { Disc3, FolderInput, FolderTree, Heart, Layers, type LucideIcon, Mic2, Plus, Search, Tags, X } from "lucide-react-native";
import { type ComponentRef, useCallback, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import type { TagDto } from "@/lib/hibiki/contracts";
import { useCanEdit } from "@/lib/offline";
import { Button, Empty, IconButton, Segmented, Skeleton, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { alpha, colors, fonts, groupColors, radius, space } from "@/ui/theme";
import { useDeleteTag, useTagDirectory } from "./data";
import { directoryRows, noteFor, type DirectoryRow, type DirectorySection, type DirectorySort } from "./tag-directory";
import { TagEditorSheet } from "./tag-editor";
import { ROW_HEIGHT, TagMenuSheet, TagRow } from "./tag-row";
import { TagCatalog, groupKeys, groups } from "./taxonomy";

const SORT_KEY = "ougi.tag-directory-sort";
const names: Record<DirectorySection, string> = { all: "Все теги", ...groups };
const icons: Record<DirectorySection, LucideIcon> = { all: Layers, source: FolderTree, artist: Mic2, genre: Disc3, mood: Heart, extra: Tags };
const sections: DirectorySection[] = ["all", ...groupKeys];

type Editing = { tag?: TagDto } | null;

/** iOS cannot present a modal or alert while another sheet is still sliding away. */
const afterSheet = (run: () => void) => setTimeout(run, 380);

export function TagsScreen() {
  const data = useTagDirectory();
  const canEdit = useCanEdit();
  const remove = useDeleteTag();
  const [section, setSection] = useState<DirectorySection>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<DirectorySort>(() => (Storage.getItemSync(SORT_KEY) === "name" ? "name" : "count"));
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [menu, setMenu] = useState<DirectoryRow | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const list = useRef<FlatList<DirectoryRow>>(null);
  const search = useRef<ComponentRef<typeof TextInput>>(null);

  const catalog = useMemo(() => new TagCatalog(data.tags ?? []), [data.tags]);
  const rows = useMemo(() => directoryRows(catalog, data.counts, data.notes, section, query, sort, expanded),
    [catalog, data.counts, data.notes, section, query, sort, expanded]);

  function restart() {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setMenu(null);
  }
  function changeSort(value: DirectorySort) {
    restart();
    setSort(value);
    Storage.setItemSync(SORT_KEY, value);
  }
  const toggle = useCallback((row: DirectoryRow) => setExpanded(old => {
    const next = new Set(old);
    if (next.has(row.key)) next.delete(row.key);
    else next.add(row.key);
    return next;
  }), []);
  const open = useCallback((row: DirectoryRow) => {
    setMenu(null);
    router.push({ pathname: "/", params: { tag: row.tag.id } });
  }, []);

  async function removeTag(row: DirectoryRow) {
    setMenu(null);
    await new Promise(resolve => afterSheet(() => resolve(undefined)));
    const ok = await confirm("Удалить тег?", `Тег «${row.tag.name}» исчезнет у записей. Зависимые плейлисты нужно сначала изменить.`);
    if (!ok) return;
    try {
      await remove.mutateAsync(row.tag.id);
      toast("Тег удалён");
    } catch (e) {
      toastError(e);
    }
  }

  const newTag = () => setEditing({});
  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sections}>
        {sections.map(value => {
          const Icon = icons[value];
          const on = value === section;
          const tint = value === "all" ? colors.accent : groupColors[value];
          return (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: on }}
              onPress={() => { restart(); setSection(value); }}
              style={[styles.section, on && { backgroundColor: alpha(tint, 0.16), borderColor: alpha(tint, 0.6) }]}>
              <Icon size={16} color={on ? tint : colors.text3} />
              <Text style={[styles.sectionText, on && { color: tint }]}>{names[value]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.search}>
        <Search size={17} color={colors.text3} />
        <TextInput ref={search} value={query} onChangeText={value => { restart(); setQuery(value); }}
          placeholder="Название или псевдоним" placeholderTextColor={colors.text4} selectionColor={colors.accent}
          accessibilityLabel="Поиск тегов" style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
        {query ? <IconButton icon={X} size={16} label="Очистить поиск" onPress={() => { restart(); setQuery(""); }} /> : null}
      </View>
      <Segmented value={sort} onChange={changeSort}
        options={[{ value: "count", label: "По числу записей" }, { value: "name", label: "По алфавиту" }]} />
      {data.fromSnapshot ? (
        <Text variant="small" style={{ color: colors.warn }}>Нет сети — теги из скачанного снимка, только просмотр</Text>
      ) : !canEdit ? <Text variant="small" style={{ color: colors.warn }}>Нет сети — изменения недоступны</Text> : null}
      <View style={styles.columns}>
        <Text variant="caption">{names[section].toUpperCase()}</Text>
        <Text variant="caption">ЗАПИСЕЙ</Text>
      </View>
    </View>
  );

  let empty;
  if (data.loading) empty = <View style={{ gap: space.md }}>{[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} height={44} />)}</View>;
  else if (data.error) empty = <Empty title="Не удалось загрузить теги" text={(data.error as Error).message}
    action={<Button label="Повторить" onPress={() => void data.refetch()} />} />;
  else empty = <Empty title={query.trim() ? "Тег не найден" : "Пока нет тегов"}
    text={query.trim() ? "Измените запрос или очистите поиск." : "Создайте первый тег в этом разделе."}
    action={query.trim() ? <Button label="Очистить поиск" onPress={() => { setQuery(""); search.current?.focus(); }} />
      : canEdit ? <Button label="Создать тег" kind="primary" onPress={newTag} /> : undefined} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{
        title: "Теги",
        headerRight: () => (
          <View style={{ flexDirection: "row" }}>
            <IconButton icon={FolderInput} label="Перенос разметки" onPress={() => router.push("/tags/migration")} />
            <IconButton icon={Plus} label="Новый тег" disabled={!canEdit || !data.tags} onPress={newTag} />
          </View>
        ),
      }} />
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={row => row.key}
        renderItem={({ item }) => (
          <TagRow row={item} count={data.tags ? data.counts[item.tag.id] ?? 0 : undefined}
            note={!!noteFor(data.notes, "tag", item.tag.id)} onOpen={open} onToggle={toggle} onMenu={setMenu} />
        )}
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ paddingHorizontal: space.lg, paddingTop: space.md }}
        ListEmptyComponent={<View style={{ paddingHorizontal: space.lg }}>{empty}</View>}
        contentContainerStyle={{ paddingBottom: 140 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={16}
        windowSize={11}
        refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => void data.refetch()}
          tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.pop} />}
      />
      <TagMenuSheet row={menu} onClose={() => setMenu(null)} onOpen={open}
        onEdit={row => { setMenu(null); afterSheet(() => setEditing({ tag: row.tag })); }} onRemove={row => void removeTag(row)} />
      <TagEditorSheet visible={!!editing} tag={editing?.tag} section={section === "all" ? "extra" : section}
        catalog={catalog} notes={data.notes} onClose={() => setEditing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space.sm, paddingRight: space.lg },
  section: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: space.md,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line2 },
  sectionText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text2 },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md,
    paddingLeft: space.md, minHeight: 44 },
  searchInput: { flex: 1, minHeight: 44, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
  columns: { flexDirection: "row", justifyContent: "space-between", paddingRight: 52 },
});
