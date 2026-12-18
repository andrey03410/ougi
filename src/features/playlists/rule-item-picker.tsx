import { CheckSquare, Film, ListPlus, Music2, Search, Square, X } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { formatDuration, mediaWord } from "@/lib/format";
import { Button, IconButton, Segmented, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { colors, fonts, radius, space } from "@/ui/theme";
import { itemNames, searchItems, type PickerItem } from "./api";

type Page = { items: PickerItem[]; nextCursor: string | null };

/** Site useItemSearch: debounced /library/page search for pickers. */
function useItemSearch(active: boolean) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<Page>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);
  async function read(signal: AbortSignal, cursor?: string) {
    setBusy(true);
    setError("");
    try {
      const result = await searchItems(query, cursor, signal);
      if (!signal.aborted) setPage(old => (cursor && old ? { ...result, items: [...old.items, ...result.items] } : result));
    } catch (failure) {
      if (!signal.aborted) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (!active) return;
    const request = new AbortController();
    controller.current = request;
    setPage(undefined);
    const timer = setTimeout(() => void read(request.signal), query.trim() ? 250 : 0);
    return () => { clearTimeout(timer); request.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, active, attempt]);
  return {
    query, setQuery, page, busy, error, retry: () => setAttempt(n => n + 1),
    more: () => { if (!busy && page?.nextCursor && controller.current) void read(controller.current.signal, page.nextCursor); },
  };
}

/** Site RuleItemPicker: chosen records of an «items» rule; order of choice is kept. */
export function RuleItemPicker({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="small">Выбрано: {ids.length} {mediaWord(ids.length)}. Порядок выбора сохраняется.</Text>
      <Button compact icon={ListPlus} label="Выбрать записи" onPress={() => setOpen(true)} style={{ alignSelf: "flex-start" }} />
      <ItemPickerSheet visible={open} ids={ids} onChange={onChange} onClose={() => setOpen(false)} />
    </View>
  );
}

function PickRow({ item, on, onPress }: { item: { id: string; title: string; kind?: string; duration?: number | null }; on: boolean; onPress: () => void }) {
  const Box = on ? CheckSquare : Square;
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={item.title}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.s1 }]}>
      <Box size={20} color={on ? colors.accent : colors.text3} />
      {item.kind === "video" ? <Film size={14} color={colors.text3} /> : item.kind ? <Music2 size={14} color={colors.text3} /> : null}
      <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>{item.title}</Text>
      {item.duration !== undefined ? <Text variant="small">{formatDuration(item.duration)}</Text> : null}
    </Pressable>
  );
}

export function ItemPickerSheet({ visible, ids, onChange, onClose }: {
  visible: boolean; ids: string[]; onChange: (ids: string[]) => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<"find" | "chosen">("find");
  const search = useItemSearch(visible && tab === "find");
  const selected = useMemo(() => new Set(ids), [ids]);
  const [names, setNames] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    if (!visible || tab !== "chosen") return;
    let active = true;
    void itemNames(ids).then(list => active && setNames(list)).catch(() => undefined);
    return () => { active = false; };
  }, [visible, tab, ids]);
  const flip = (id: string) => onChange(selected.has(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const chosen = names.filter(n => selected.has(n.id));
  return (
    <Sheet visible={visible} onClose={onClose} title="Выбранные записи" scroll={false} full
      footer={<Button kind="primary" label="Готово" style={{ flex: 1 }} onPress={onClose} />}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <Segmented value={tab} onChange={setTab} options={[{ value: "find", label: "Найти" }, { value: "chosen", label: `Выбрано ${ids.length}` }]} />
        {tab === "find" ? (
          <View style={styles.search}>
            <Search size={16} color={colors.text3} />
            <TextInput value={search.query} onChangeText={search.setQuery} placeholder="Найти запись…" placeholderTextColor={colors.text4}
              style={styles.input} selectionColor={colors.accent} accessibilityLabel="Найти запись для правила" />
            {search.query ? <IconButton icon={X} label="Очистить" size={16} onPress={() => search.setQuery("")} /> : null}
          </View>
        ) : null}
      </View>
      {tab === "find" ? (
        <FlatList
          style={{ flex: 1 }}
          data={search.page?.items ?? []}
          keyExtractor={item => item.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <PickRow item={item} on={selected.has(item.id)} onPress={() => flip(item.id)} />}
          onEndReached={search.more}
          onEndReachedThreshold={1}
          ListEmptyComponent={search.page && !search.busy && !search.error
            ? <Text variant="small" style={styles.note}>{search.query ? "Записи не найдены." : "Сначала добавьте записи в медиатеку."}</Text> : undefined}
          ListFooterComponent={<View style={styles.note}>
            {search.busy ? <ActivityIndicator color={colors.accent} /> : null}
            {search.error ? <>
              <Text variant="small" style={{ color: colors.danger }}>{search.error}</Text>
              <Button compact label="Повторить" onPress={search.retry} />
            </> : null}
          </View>}
        />
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={chosen}
          keyExtractor={item => item.id}
          renderItem={({ item }) => <PickRow item={item} on onPress={() => flip(item.id)} />}
          ListEmptyComponent={<Text variant="small" style={styles.note}>{ids.length ? "Загружаем записи…" : "Записи не выбраны."}</Text>}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, minHeight: 52 },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md, borderRadius: radius.md,
    backgroundColor: colors.s2, minHeight: 44 },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 16, minHeight: 44 },
  note: { padding: space.lg, gap: space.sm, alignItems: "center" },
});
