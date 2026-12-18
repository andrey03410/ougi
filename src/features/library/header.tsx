import { router } from "expo-router";
import {
  ArrowDownUp, ChevronRight, FolderTree, GalleryHorizontalEnd, Layers, List, Play, Plus, Search, Shuffle, SlidersHorizontal, X,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { DownloadButton } from "@/features/downloads/download-button";
import { mediaWord } from "@/lib/format";
import { Button, IconButton, TagChip, Text } from "@/ui/primitives";
import { tagColor } from "@/ui/tag-colors";
import { alpha, colors, fonts, radius, space, touch } from "@/ui/theme";
import { addTag, currentSource, selectedIn, sourceChildren, sourceSiblings, sourceTrail, tagSuggestions, withSource } from "./filters";
import {
  activeFilterCount, changeLibrarySort, libraryFilterConditions, librarySorts, newRandomSeed, resetLibraryFilters,
  type LibrarySearch, type LibraryView,
} from "./search";
import { groupKeys, groupOf, groups, type TagCatalog } from "./taxonomy";

type Counts = Readonly<Record<string, number>> | undefined;
type Change = (next: (current: LibrarySearch) => LibrarySearch) => void;

const count = (n: number) => `${n.toLocaleString("ru-RU")} ${mediaWord(n)}`;

export function TitleBar({ subtitle, canEdit, snapshotIds }: { subtitle: string; canEdit: boolean; snapshotIds: string[] }) {
  return (
    <View style={styles.title}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="hero">Медиатека</Text>
        <Text variant="small" numberOfLines={1}>{subtitle}</Text>
      </View>
      <DownloadButton kind="all" target="all" title="Вся медиатека" ids={snapshotIds} variant="icon" />
      <IconButton icon={Plus} label={canEdit ? "Добавить медиа" : "Добавить медиа — нет сети"} disabled={!canEdit}
        onPress={() => router.push("/import")} style={canEdit ? { backgroundColor: colors.accent } : undefined}
        color={canEdit ? colors.accentInk : colors.text} />
    </View>
  );
}

export function SearchBar({ search, onChange, catalog, counts, onFilters, onSort }: {
  search: LibrarySearch; onChange: Change; catalog: TagCatalog; counts: Counts; onFilters: () => void; onSort: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const suggestions = useMemo(() => (focused ? tagSuggestions(catalog, search.query, counts) : []), [focused, catalog, search.query, counts]);
  const filters = activeFilterCount(search, catalog);
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Search size={18} color={colors.text3} />
          <TextInput
            value={search.query}
            onChangeText={query => onChange(current => ({ ...current, query }))}
            placeholder="Треки, исполнители, источники…"
            placeholderTextColor={colors.text4}
            selectionColor={colors.accent}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel="Поиск по названию, тегам и заметкам"
          />
          {search.query ? (
            <Pressable hitSlop={10} onPress={() => onChange(current => ({ ...current, query: "" }))} accessibilityLabel="Очистить поиск">
              <X size={18} color={colors.text3} />
            </Pressable>
          ) : null}
        </View>
        <View>
          <IconButton icon={SlidersHorizontal} label={filters ? `Фильтры, активно ${filters}` : "Фильтры"} active={filters > 0} onPress={onFilters} />
          {filters ? <View style={styles.dot}><Text style={styles.dotText}>{filters}</Text></View> : null}
        </View>
        <IconButton icon={ArrowDownUp} label={`Порядок: ${librarySorts[search.sort]}`} onPress={onSort} />
      </View>
      {suggestions.length ? (
        <View style={styles.suggest}>
          <Text variant="caption" style={{ paddingHorizontal: space.md, paddingTop: space.sm }}>ТЕГИ — ДОБАВИТЬ В ФИЛЬТР</Text>
          {suggestions.map(suggestion => {
            const parts = suggestion.path.split(" › ");
            return (
              <Pressable key={suggestion.tag.id} accessibilityRole="button" accessibilityLabel={`Фильтр: ${suggestion.tag.name}`}
                onPress={() => onChange(current => ({ ...addTag(current, catalog, suggestion.tag.id), query: "" }))}
                style={({ pressed }) => [styles.suggestRow, pressed && { backgroundColor: colors.s2 }]}>
                <View style={[styles.swatch, { backgroundColor: tagColor(suggestion.tag) }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{parts[parts.length - 1]}{suggestion.alias ? ` · «${suggestion.alias}»` : ""}</Text>
                  <Text variant="caption" numberOfLines={1}>
                    {[parts.length > 1 ? parts.slice(0, -1).join(" › ") : groups[groupOf(suggestion.tag)],
                      suggestion.count ? count(suggestion.count) : "нет в выдаче"].join(" · ")}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function SourceTabs({ search, onChange, catalog, counts, total, view, onView }: {
  search: LibrarySearch; onChange: Change; catalog: TagCatalog; counts: Counts; total: number; view: LibraryView; onView: (view: LibraryView) => void;
}) {
  const roots = sourceChildren(catalog, "", counts);
  const source = currentSource(search, catalog);
  const root = source ? sourceTrail(catalog, source.id)[0] : undefined;
  return (
    <View style={styles.tabsRow}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} style={{ flex: 1 }}>
        <Tab label="Всё" count={!root ? total : undefined} on={!root} onPress={() => onChange(current => withSource(current, catalog, undefined))} />
        {roots.map(tag => (
          <Tab key={tag.id} label={tag.name} count={counts?.[tag.id] ?? 0} on={root?.id === tag.id} color={tagColor(tag)}
            zero={!!counts && !counts[tag.id]}
            onPress={() => onChange(current => withSource(current, catalog, root?.id === tag.id && source?.id === tag.id ? undefined : tag.id))} />
        ))}
      </ScrollView>
      <View style={styles.viewToggle}>
        <IconButton icon={List} label="Список" size={18} active={view === "list"} onPress={() => onView("list")} style={styles.viewButton} />
        <IconButton icon={GalleryHorizontalEnd} label="Обзор разделов" size={18} active={view === "browse"} onPress={() => onView("browse")} style={styles.viewButton} />
      </View>
    </View>
  );
}

function Tab({ label, count: n, on, color = colors.accent, zero, onPress }: {
  label: string; count?: number; on: boolean; color?: string; zero?: boolean; onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
      style={({ pressed }) => [styles.tab, on && { backgroundColor: alpha(color, 0.18), borderColor: alpha(color, 0.5) },
        zero && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}>
      {label === "Всё" ? <Layers size={14} color={on ? color : colors.text2} /> : null}
      <Text style={[styles.tabText, on && { color }]} numberOfLines={1}>{label}</Text>
      {n !== undefined ? <Text style={styles.tabCount}>{n.toLocaleString("ru-RU")}</Text> : null}
    </Pressable>
  );
}

/** Breadcrumbs of the source tree with the sections inside and nearby (SourceTrail). */
export function SourceTrail({ search, onChange, catalog, counts }: { search: LibrarySearch; onChange: Change; catalog: TagCatalog; counts: Counts }) {
  const source = currentSource(search, catalog);
  if (!source) return null;
  const trail = sourceTrail(catalog, source.id);
  const inside = sourceChildren(catalog, source.id, counts).filter(tag => !counts || counts[tag.id]);
  const near = trail.length < 2 ? [] : sourceSiblings(catalog, source.id, counts).filter(tag => !counts || counts[tag.id]);
  if (trail.length < 2 && !inside.length) return null;
  const go = (id: string | undefined) => onChange(current => withSource(current, catalog, id));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trail} keyboardShouldPersistTaps="handled">
      <FolderTree size={15} color={colors.text3} />
      {trail.slice(0, -1).map(tag => (
        <View key={tag.id} style={styles.crumb}>
          <Pressable onPress={() => go(tag.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Раздел ${tag.name}`}>
            <Text variant="small" style={{ color: colors.text }}>{tag.name}</Text>
          </Pressable>
          <ChevronRight size={14} color={colors.text4} />
        </View>
      ))}
      {trail.length > 1 ? <TagChip tag={source} state="on" large /> : null}
      {inside.length ? <Text variant="caption">{trail.length < 2 ? "РАЗДЕЛЫ" : "ВНУТРИ"}</Text> : null}
      {inside.slice(0, 30).map(tag => <TagChip key={tag.id} tag={{ ...tag, label: `${tag.name} ${counts?.[tag.id] ?? ""}`.trim() }} state="off" large onPress={() => go(tag.id)} />)}
      {near.length ? <Text variant="caption">РЯДОМ</Text> : null}
      {near.slice(0, 20).map(tag => <TagChip key={tag.id} tag={{ ...tag, label: `${tag.name} ${counts?.[tag.id] ?? ""}`.trim() }} state="off" large onPress={() => go(tag.id)} />)}
    </ScrollView>
  );
}

/** Active filters: tags by group («или»/«и» inside a group, «И» between groups) and other conditions. */
export function ActiveFilters({ search, onChange, catalog }: { search: LibrarySearch; onChange: Change; catalog: TagCatalog }) {
  const known = groupKeys.filter(group => group !== "source").map(group => ({ group, ids: selectedIn(search, catalog, group) })).filter(set => set.ids.length);
  const unknown = search.tagIds.filter(id => !catalog.byId.has(id));
  const others = libraryFilterConditions(search);
  if (!known.length && !unknown.length && !others.length) return null;
  const remove = (id: string) => onChange(current => ({ ...current, tagIds: current.tagIds.filter(other => other !== id) }));
  const parts: React.ReactNode[] = [];
  for (const { group, ids } of known) {
    const all = search.tagAll?.includes(group);
    ids.forEach((id, index) => {
      if (index > 0) parts.push(<Text key={`${id}-or`} variant="caption">{all ? "и" : "или"}</Text>);
      parts.push(<TagChip key={id} tag={catalog.byId.get(id)!} state="on" onRemove={() => remove(id)} onPress={() => remove(id)} />);
    });
  }
  for (const id of unknown) parts.push(<TagChip key={id} tag={{ name: "Удалённый тег" }} state="off" onRemove={() => remove(id)} onPress={() => remove(id)} />);
  for (const condition of others) {
    parts.push(<TagChip key={condition.key} tag={{ name: condition.label, group: "performance" }} state="off"
      onRemove={() => onChange(condition.clear)} onPress={() => onChange(condition.clear)} />);
  }
  return (
    <View style={styles.activeRow}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.active} style={{ flex: 1 }}>{parts}</ScrollView>
      <Button compact kind="ghost" label="Сбросить" onPress={() => onChange(current => ({ ...resetLibraryFilters(current), tagIds: current.tagIds.filter(id => catalog.byId.get(id)?.group === "source") }))} />
    </View>
  );
}

export function ResultsBar({ search, onChange, total, loading, onPlay, onShuffle, note }: {
  search: LibrarySearch; onChange: Change; total: number; loading: boolean; onPlay: () => void; onShuffle: () => void; note?: string;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.results}>
        <Text variant="bodyStrong" style={[{ flex: 1 }, loading && { opacity: 0.5 }]} accessibilityLiveRegion="polite">{count(total)}</Text>
        <Button compact kind="subtle" icon={Shuffle} label="Перемешать" disabled={!total} onPress={onShuffle} />
        <Button compact kind="primary" icon={Play} label="Играть" disabled={!total} onPress={onPlay} />
      </View>
      {search.sort === "random" ? (
        <Button compact kind="ghost" icon={Shuffle} label="Перемешать ещё раз" style={{ alignSelf: "flex-start" }}
          onPress={() => onChange(current => ({ ...current, randomSeed: newRandomSeed() }))} />
      ) : null}
      {search.sort === "recent" ? (
        <Button compact kind="ghost" icon={X} label="Выключить «Недавно слушал»" style={{ alignSelf: "flex-start" }}
          onPress={() => onChange(current => changeLibrarySort(current, current.previousSort ?? "added-desc"))} />
      ) : null}
      {note ? <Text variant="small" style={{ color: colors.warn }}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: "row", alignItems: "center", gap: space.sm },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  searchField: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: touch, borderRadius: radius.md,
    backgroundColor: colors.s2, paddingHorizontal: space.md },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 16, paddingVertical: 10 },
  dot: { position: "absolute", top: 4, right: 4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.accent,
    alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  dotText: { fontFamily: fonts.semibold, fontSize: 10, color: colors.accentInk },
  suggest: { backgroundColor: colors.pop, borderRadius: radius.md, overflow: "hidden" },
  suggestRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 52, paddingHorizontal: space.md },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  tabsRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  tabs: { gap: space.sm, alignItems: "center", paddingRight: space.sm },
  tab: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: space.md, borderRadius: radius.pill,
    backgroundColor: colors.s1, borderWidth: 1, borderColor: "transparent" },
  tabText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text2, maxWidth: 180 },
  tabCount: { fontFamily: fonts.regular, fontSize: 12, color: colors.text3, fontVariant: ["tabular-nums"] },
  viewToggle: { flexDirection: "row", backgroundColor: colors.s1, borderRadius: radius.md },
  viewButton: { width: 40, height: 40, borderRadius: radius.sm },
  trail: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingRight: space.lg },
  crumb: { flexDirection: "row", alignItems: "center", gap: 4 },
  activeRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  active: { flexDirection: "row", alignItems: "center", gap: 6, paddingRight: space.sm },
  results: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
