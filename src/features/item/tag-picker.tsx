import { Check, Minus, Plus, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, SectionList, StyleSheet, TextInput, View } from "react-native";
import type { TagDto } from "@/lib/hibiki/contracts";
import { useCanEdit } from "@/lib/offline";
import { Button, Empty, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { tagColor } from "@/ui/tag-colors";
import { alpha, colors, fonts, groupColors, radius, space } from "@/ui/theme";
import { toastError } from "@/ui/toast";
import { createTag, useTagCatalog } from "./queries";
import { groupKeys, groupOf, groups, normalize, tagLabel, type TagGroup } from "./taxonomy";

type State = "off" | "part" | "on";

/** Tap cycle of the site's bulk tagger: partial → everybody → nobody → as before; off ⇄ on. */
function nextTarget(state: State, target: boolean | undefined): boolean | undefined {
  if (target === undefined) return state !== "on";
  if (target) return state === "off" ? undefined : false;
  return undefined;
}

/**
 * Choose tags for one or several records: search by name or alias, grouped by tag group with
 * the group colours, and a new tag created inline as on the site. Changes apply on «Применить».
 */
export function TagPickerSheet({ visible, onClose, title, selected, partial = [], onApply, group }: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  selected: string[];
  partial?: string[];
  onApply: (change: { add: string[]; remove: string[] }) => void | Promise<void>;
  /** Limits the picker to one group (the record screen's «Добавить» of a section). */
  group?: TagGroup;
}) {
  const { catalog, loading, error, refetch } = useTagCatalog();
  const canEdit = useCanEdit();
  const [query, setQuery] = useState("");
  const [targets, setTargets] = useState<Map<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<TagGroup | null>(null);
  const [created, setCreated] = useState<TagDto[]>([]);

  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setTargets(new Map());
    setCreated([]);
  }, [visible]);

  const base = (id: string): State => selected.includes(id) ? "on" : partial.includes(id) ? "part" : "off";
  const effective = (id: string): State => {
    const target = targets.get(id);
    return target === undefined ? base(id) : target ? "on" : "off";
  };
  const allowed = group ? [group] : groupKeys;
  const sections = useMemo(() => {
    const extra = created.filter(tag => !catalog.byId.has(tag.id));
    const matches = [...catalog.find(query), ...extra.filter(tag => !query.trim() || normalize(tag.name).includes(normalize(query)))];
    const chosen = (tag: TagDto) => selected.includes(tag.id) || partial.includes(tag.id) ? 0 : 1;
    return allowed.flatMap(key => {
      const data = matches.filter(tag => groupOf(tag) === key)
        .map(tag => ({ tag, label: tagLabel(tag, catalog) }))
        .sort((a, b) => chosen(a.tag) - chosen(b.tag) || (key === "source" ? a.label.localeCompare(b.label, "ru") : 0));
      return data.length ? [{ key, title: groups[key], data }] : [];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, query, created, group, visible]);
  const exact = !!query.trim() && [...catalog.find(query), ...created].some(tag =>
    allowed.includes(groupOf(tag)) && normalize(tag.name) === normalize(query));

  function toggle(id: string) {
    setTargets(old => {
      const next = new Map(old);
      const value = nextTarget(base(id), old.get(id));
      if (value === undefined) next.delete(id); else next.set(id, value);
      return next;
    });
  }

  async function create(target: TagGroup) {
    setCreating(target);
    try {
      const tag = await createTag(query, target);
      setCreated(old => [...old, tag]);
      setTargets(old => new Map(old).set(tag.id, true));
      setQuery("");
    } catch (e) {
      toastError(e);
    } finally {
      setCreating(null);
    }
  }

  async function apply() {
    const add: string[] = [], remove: string[] = [];
    for (const [id, on] of targets) {
      if (on && base(id) !== "on") add.push(id);
      if (!on && base(id) !== "off") remove.push(id);
    }
    if (!add.length && !remove.length) { onClose(); return; }
    setBusy(true);
    try {
      await onApply({ add, remove });
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  const changes = targets.size;
  return (
    <Sheet visible={visible} onClose={onClose} title={title ?? (group ? groups[group] : "Теги")} scroll={false} full
      footer={<>
        <Button label="Отмена" onPress={onClose} style={{ flex: 1 }} />
        <Button label={changes ? `Применить · ${changes}` : "Применить"} kind="primary" busy={busy} disabled={!canEdit}
          onPress={() => void apply()} style={{ flex: 1 }} />
      </>}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <View style={styles.search}>
          <Search size={16} color={colors.text3} />
          <TextInput value={query} onChangeText={setQuery} placeholder={group ? `Найти: ${groups[group].toLocaleLowerCase()}` : "Название или псевдоним"}
            placeholderTextColor={colors.text4} selectionColor={colors.accent} style={styles.input} autoCorrect={false}
            returnKeyType="search" accessibilityLabel="Поиск тегов" />
        </View>
        {query.trim() && !exact ? (
          <View style={{ gap: space.xs }}>
            <Text variant="small">Создать «{query.trim()}»{canEdit ? "" : " — нет сети, изменения недоступны"}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
              {allowed.map(key => (
                <Pressable key={key} disabled={!canEdit || !!creating} onPress={() => void create(key)} accessibilityRole="button"
                  accessibilityLabel={`Создать «${query.trim()}» в разделе «${groups[key]}»`}
                  style={({ pressed }) => [styles.create, { borderColor: alpha(groupColors[key], 0.5) }, pressed && { opacity: 0.7 },
                    !canEdit && { opacity: 0.4 }]}>
                  {creating === key ? <ActivityIndicator size="small" color={groupColors[key]} /> : <Plus size={14} color={groupColors[key]} />}
                  <Text style={[styles.createText, { color: groupColors[key] }]}>{groups[key]}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </View>
      {loading ? <ActivityIndicator style={{ margin: space.xl }} color={colors.accent} />
        : error && !catalog.active.length ? <Empty title="Не удалось загрузить теги" text={(error as Error).message}
          action={<Button label="Повторить" onPress={() => void refetch()} />} />
        : (
          <SectionList
            sections={sections}
            keyExtractor={row => row.tag.id}
            keyboardShouldPersistTaps="handled"
            stickySectionHeadersEnabled={false}
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}
            initialNumToRender={24}
            renderSectionHeader={({ section }) => (
              <View style={styles.header}>
                <View style={[styles.dot, { backgroundColor: groupColors[section.key] }]} />
                <Text variant="caption" style={{ color: groupColors[section.key] }}>{section.title.toUpperCase()}</Text>
              </View>
            )}
            renderItem={({ item: row }) => (
              <PickerRow tag={row.tag} label={row.label} state={effective(row.tag.id)} changed={targets.has(row.tag.id)}
                onPress={() => toggle(row.tag.id)} />
            )}
            ListEmptyComponent={<Empty title={query ? "Совпадений нет" : "Пока нет тегов"} text={query ? "Создайте новый тег кнопкой выше." : undefined} />}
          />
        )}
    </Sheet>
  );
}

function PickerRow({ tag, label, state, changed, onPress }: { tag: TagDto; label: string; state: State; changed: boolean; onPress: () => void }) {
  const c = tagColor(tag);
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox"
      accessibilityState={{ checked: state === "on" ? true : state === "part" ? "mixed" : false }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.s1 }]}>
      <View style={[styles.box, { borderColor: alpha(c, 0.6) }, state === "on" && { backgroundColor: c, borderColor: c },
        state === "part" && { backgroundColor: alpha(c, 0.35) }]}>
        {state === "on" ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : state === "part" ? <Minus size={14} color={colors.text} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="body" numberOfLines={1} style={changed && { color: colors.accent2 }}>{label}</Text>
        {tag.aliases?.length ? <Text variant="small" numberOfLines={1}>{tag.aliases.slice(0, 2).join(", ")}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md, paddingHorizontal: space.md },
  input: { flex: 1, minHeight: 44, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
  create: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1 },
  createText: { fontFamily: fonts.medium, fontSize: 13 },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingTop: space.lg, paddingBottom: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48, paddingVertical: 4, borderRadius: radius.sm },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
