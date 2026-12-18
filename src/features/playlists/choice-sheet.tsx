import { Check, ChevronDown, Search } from "lucide-react-native";
import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { colors, fonts, radius, space } from "@/ui/theme";
import { matchesSearch } from "./model";

export type Choice<T extends string> = { value: T; label: string; hint?: string };

/** Native replacement of a <select>: a field that opens a bottom sheet of options (searchable for long lists). */
export function ChoiceField<T extends string>({ label, value, options, onChange, placeholder, title, disabled }: {
  label?: string; value: T | ""; options: Choice<T>[]; onChange: (value: T) => void; placeholder?: string; title?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text variant="caption">{label.toUpperCase()}</Text> : null}
      <Pressable disabled={disabled} onPress={() => setOpen(true)} accessibilityRole="button"
        accessibilityLabel={`${label ?? title ?? ""}: ${current?.label ?? placeholder ?? ""}`}
        style={({ pressed }) => [styles.field, pressed && { backgroundColor: colors.s3 }, disabled && { opacity: 0.45 }]}>
        <Text variant="body" numberOfLines={1} style={[{ flex: 1 }, !current && { color: colors.text4 }]}>{current?.label ?? placeholder ?? "Выберите"}</Text>
        <ChevronDown size={18} color={colors.text3} />
      </Pressable>
      <ChoiceSheet visible={open} title={title ?? label ?? ""} options={options} value={value}
        onClose={() => setOpen(false)} onPick={v => { setOpen(false); onChange(v); }} />
    </View>
  );
}

export function ChoiceSheet<T extends string>({ visible, title, options, value, onPick, onClose }: {
  visible: boolean; title: string; options: Choice<T>[]; value: T | ""; onPick: (value: T) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const searchable = options.length > 12;
  const shown = useMemo(() => options.filter(o => matchesSearch(query, o.label, o.hint)), [options, query]);
  const row = ({ item }: { item: Choice<T> }) => (
    <Pressable onPress={() => onPick(item.value)} accessibilityRole="button" accessibilityState={{ selected: item.value === value }}
      style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.s1 }]}>
      <View style={{ flex: 1 }}>
        <Text variant="body" style={item.value === value ? { color: colors.accent } : undefined}>{item.label}</Text>
        {item.hint ? <Text variant="small">{item.hint}</Text> : null}
      </View>
      {item.value === value ? <Check size={18} color={colors.accent} /> : null}
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={() => { setQuery(""); onClose(); }} title={title} scroll={false} full={searchable}>
      {searchable ? (
        <View style={[styles.search, { margin: space.lg, marginBottom: space.sm }]}>
          <Search size={16} color={colors.text3} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Найти…" placeholderTextColor={colors.text4}
            style={styles.input} selectionColor={colors.accent} />
        </View>
      ) : null}
      <FlatList style={searchable ? { flex: 1 } : undefined} data={shown} keyExtractor={o => o.value} renderItem={row}
        keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.md }}
        ListEmptyComponent={<Text variant="small" style={{ padding: space.lg }}>Ничего не найдено</Text>} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 44, borderRadius: radius.md, backgroundColor: colors.s2, paddingHorizontal: space.md,
    flexDirection: "row", alignItems: "center", gap: space.sm },
  option: { minHeight: 48, paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: "row", alignItems: "center", gap: space.md },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md, borderRadius: radius.md,
    backgroundColor: colors.s2, minHeight: 44 },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 16, minHeight: 44 },
});
