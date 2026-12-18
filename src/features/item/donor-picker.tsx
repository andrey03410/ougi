import { Search } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { formatDuration } from "@/lib/format";
import { Button, Empty, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { colors, fonts, radius, space } from "@/ui/theme";

type PickerItem = Pick<ItemDto, "id" | "title" | "kind" | "duration">;
type Page = { items: PickerItem[]; nextCursor: string | null };

/** Port of the site's ItemSelect: search the library for the record that gives the picture. */
export function DonorPickerSheet({ visible, onClose, onPick, excludeId }: {
  visible: boolean; onClose: () => void; onPick: (item: PickerItem) => void; excludeId: string;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<Page>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const controller = useRef<AbortController>(undefined);

  async function read(signal: AbortSignal, cursor?: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api<Page>("/library/page", "POST", { filters: { query }, picker: true, cursor }, signal);
      if (!signal.aborted) setPage(old => cursor && old ? { ...result, items: [...old.items, ...result.items] } : result);
    } catch (failure) {
      if (!signal.aborted) setError((failure as Error).message);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    if (!visible) return;
    const request = new AbortController();
    controller.current = request;
    setPage(undefined);
    const timer = setTimeout(() => void read(request.signal), query.trim() ? 250 : 0);
    return () => { clearTimeout(timer); request.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, retry, visible]);

  const items = page?.items.filter(item => item.id !== excludeId) ?? [];
  return (
    <Sheet visible={visible} onClose={onClose} title="Запись с видеорядом" scroll={false} full>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
        <View style={styles.search}>
          <Search size={16} color={colors.text3} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Найти запись" placeholderTextColor={colors.text4}
            selectionColor={colors.accent} style={styles.input} autoCorrect={false} accessibilityLabel="Поиск записи" />
        </View>
      </View>
      {error ? <Empty title="Не удалось загрузить" text={error} action={<Button label="Повторить" onPress={() => setRetry(n => n + 1)} />} />
        : (
          <FlatList
            data={items}
            keyExtractor={item => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space.lg }}
            getItemLayout={(_, index) => ({ length: 56, offset: 56 * index, index })}
            onEndReachedThreshold={0.5}
            onEndReached={() => { if (!busy && page?.nextCursor && controller.current) void read(controller.current.signal, page.nextCursor); }}
            renderItem={({ item }) => (
              <Pressable onPress={() => { onPick(item); onClose(); }} accessibilityRole="button"
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.s1 }]}>
                <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>{item.title}</Text>
                <Text variant="small">{item.kind === "video" ? "Видео · " : ""}{formatDuration(item.duration)}</Text>
              </Pressable>
            )}
            ListEmptyComponent={busy ? <ActivityIndicator color={colors.accent} style={{ margin: space.xl }} /> : <Empty title="Ничего не найдено" />}
            ListFooterComponent={busy && items.length ? <ActivityIndicator color={colors.accent} style={{ margin: space.md }} /> : undefined}
          />
        )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md, paddingHorizontal: space.md },
  input: { flex: 1, minHeight: 44, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
  row: { height: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.sm, borderRadius: radius.sm },
});
