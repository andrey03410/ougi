import { Check } from "lucide-react-native";
import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { Field, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { colors, space } from "@/ui/theme";

export type SelectOption = { id: string; label: string; hint?: string; color?: string };

/** Single choice from a list with search: the native form of the site's <select>. */
export function SelectSheet({ visible, onClose, title, options, value, onSelect, searchable }: {
  visible: boolean; onClose: () => void; title: string; options: SelectOption[]; value: string;
  onSelect: (id: string) => void; searchable?: boolean;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("ru");
    return q ? options.filter(o => o.label.toLocaleLowerCase("ru").includes(q) || o.hint?.toLocaleLowerCase("ru").includes(q)) : options;
  }, [options, query]);
  return (
    <Sheet visible={visible} onClose={onClose} title={title} scroll={false} full={options.length > 8}>
      {searchable ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
          <Field placeholder="Поиск" value={query} onChangeText={setQuery} autoCorrect={false} />
        </View>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={o => o.id || "_empty"}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: space.sm }}
        renderItem={({ item }) => (
          <Pressable onPress={() => { onSelect(item.id); onClose(); }} accessibilityRole="button" accessibilityState={{ selected: item.id === value }}
            style={({ pressed }) => [{ minHeight: 52, paddingHorizontal: space.lg, flexDirection: "row", alignItems: "center", gap: space.md },
              pressed && { backgroundColor: colors.s1 }]}>
            {item.color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.color }} /> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="bodyStrong" numberOfLines={1} style={item.id === value ? { color: colors.accent } : undefined}>{item.label}</Text>
              {item.hint ? <Text variant="small" numberOfLines={1}>{item.hint}</Text> : null}
            </View>
            {item.id === value ? <Check size={18} color={colors.accent} /> : null}
          </Pressable>
        )}
        ListEmptyComponent={<Text variant="small" style={{ padding: space.lg }}>Ничего не найдено</Text>}
      />
    </Sheet>
  );
}

/** A field-like button that opens a SelectSheet. */
export function SelectField({ label, value, placeholder, onPress, disabled }: {
  label: string; value?: string; placeholder: string; onPress: () => void; disabled?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption">{label.toUpperCase()}</Text>
      <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? placeholder}`}
        style={({ pressed }) => [{ minHeight: 44, borderRadius: 12, backgroundColor: colors.s2, paddingHorizontal: space.md, justifyContent: "center" },
          pressed && { opacity: 0.8 }, disabled && { opacity: 0.5 }]}>
        <Text variant="body" numberOfLines={1} style={!value ? { color: colors.text4 } : undefined}>{value ?? placeholder}</Text>
      </Pressable>
    </View>
  );
}
