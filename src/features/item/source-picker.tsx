import { Check, ChevronLeft, ChevronRight, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import type { TagDto } from "@/lib/hibiki/contracts";
import { Empty, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { alpha, colors, fonts, groupColors, radius, space } from "@/ui/theme";
import { sourceChildren, sourceTrail, type TagCatalog } from "./taxonomy";

const c = groupColors.source;

/**
 * Touch version of the site's Miller columns over the source tree: one level at a time with a
 * breadcrumb; the box assigns, the row opens children. Changes autosave like on the site.
 */
export function SourcePickerSheet({ visible, onClose, catalog, selected, onToggle }: {
  visible: boolean; onClose: () => void; catalog: TagCatalog; selected: string[]; onToggle: (id: string) => void;
}) {
  const [path, setPath] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!visible) return;
    setQuery("");
    const first = selected.find(id => catalog.byId.get(id)?.group === "source");
    if (!first) { setPath([]); return; }
    const trail = sourceTrail(catalog, first).map(tag => tag.id);
    setPath(catalog.children.get(first)?.length ? trail : trail.slice(0, -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const parent = path.at(-1) ?? "";
  const rows = useMemo(() => query.trim()
    ? catalog.find(query, "source").slice(0, 60).map(tag => ({ tag, label: catalog.paths(tag.id)[0] ?? tag.name }))
    : sourceChildren(catalog, parent).map(tag => ({ tag, label: tag.name })), [catalog, query, parent]);
  const assignedBelow = (id: string) => selected.some(other => other !== id && sourceTrail(catalog, other).some(tag => tag.id === id));

  return (
    <Sheet visible={visible} onClose={onClose} title="Источник" scroll={false} full>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <View style={styles.search}>
          <Search size={16} color={colors.text3} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Найти источник по названию или псевдониму"
            placeholderTextColor={colors.text4} selectionColor={colors.accent} style={styles.input} autoCorrect={false}
            accessibilityLabel="Поиск источника" />
        </View>
        {!query.trim() && path.length > 0 ? (
          <Pressable onPress={() => setPath(path.slice(0, -1))} accessibilityRole="button" accessibilityLabel="Уровень выше"
            style={styles.crumb}>
            <ChevronLeft size={18} color={colors.accent} />
            <Text variant="small" numberOfLines={1} style={{ flex: 1, color: colors.text }}>
              {["Корни", ...path.map(id => catalog.byId.get(id)?.name ?? "…")].join(" › ")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={row => row.tag.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}
        getItemLayout={(_, index) => ({ length: 52, offset: 52 * index, index })}
        renderItem={({ item: row }) => (
          <SourceRow tag={row.tag} label={row.label} on={selected.includes(row.tag.id)} below={assignedBelow(row.tag.id)}
            kids={!query.trim() && !!catalog.children.get(row.tag.id)?.length}
            onToggle={() => onToggle(row.tag.id)}
            onOpen={() => setPath([...path, row.tag.id])} />
        )}
        ListEmptyComponent={<Empty title={query ? "Ничего не найдено" : "Пусто"} />}
      />
    </Sheet>
  );
}

function SourceRow({ tag, label, on, below, kids, onToggle, onOpen }: {
  tag: TagDto; label: string; on: boolean; below: boolean; kids: boolean; onToggle: () => void; onOpen: () => void;
}) {
  return (
    <View style={styles.row}>
      <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
        accessibilityLabel={(on ? "Снять «" : "Выбрать «") + tag.name + "»"} style={styles.boxHit}>
        <View style={[styles.box, on && { backgroundColor: c, borderColor: c }, !on && below && { backgroundColor: alpha(c, 0.25) }]}>
          {on ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : null}
        </View>
      </Pressable>
      <Pressable onPress={kids ? onOpen : onToggle} style={({ pressed }) => [styles.name, pressed && { backgroundColor: colors.s1 }]}
        accessibilityRole="button" accessibilityLabel={kids ? `Открыть «${tag.name}»` : label}>
        <Text variant="body" numberOfLines={1} style={{ flex: 1, color: on ? c : colors.text }}>{label}</Text>
        {kids ? <ChevronRight size={18} color={colors.text3} /> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md, paddingHorizontal: space.md },
  input: { flex: 1, minHeight: 44, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
  crumb: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 44 },
  row: { flexDirection: "row", alignItems: "center", height: 52 },
  boxHit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: alpha(c, 0.6), alignItems: "center", justifyContent: "center" },
  name: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, height: 48, paddingHorizontal: space.sm, borderRadius: radius.sm },
});
