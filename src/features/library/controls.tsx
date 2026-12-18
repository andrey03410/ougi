// Small touch controls of the library sheets.
import { Check, ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/ui/primitives";
import { alpha, colors, fonts, radius, space, touch } from "@/ui/theme";

export function ChoiceChips<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map(option => {
        const on = option.value === value;
        return (
          <Pressable key={option.value || "any"} onPress={() => onChange(option.value)} accessibilityRole="radio"
            accessibilityState={{ checked: on }} style={({ pressed }) => [styles.choice, on && styles.choiceOn, pressed && { opacity: 0.75 }]}>
            <Text style={[styles.choiceText, on && { color: colors.accentInk }]} numberOfLines={1}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CheckRow({ label, checked, count, color, onPress, dim, left }: {
  label: string; checked: boolean; count?: number | string; color?: string; onPress: () => void; dim?: boolean; left?: ReactNode;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label}
      style={({ pressed }) => [styles.check, pressed && { backgroundColor: colors.s1 }]}>
      <View style={[styles.box, checked && { backgroundColor: color ?? colors.accent, borderColor: color ?? colors.accent }]}>
        {checked ? <Check size={13} strokeWidth={3} color={colors.accentInk} /> : null}
      </View>
      {left}
      <Text variant="body" numberOfLines={1} style={[{ flex: 1 }, dim && { color: colors.text3 }]}>{label}</Text>
      {count !== undefined ? <Text variant="small" style={{ fontVariant: ["tabular-nums"] }}>{count}</Text> : null}
    </Pressable>
  );
}

export function NavRow({ label, value, badge, color, onPress, icon }: {
  label: string; value?: string; badge?: number; color?: string; onPress: () => void; icon?: ReactNode;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.nav, pressed && { backgroundColor: colors.s1 }]}>
      {icon}
      <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{label}</Text>
      {value ? <Text variant="small" numberOfLines={1} style={{ maxWidth: "45%" }}>{value}</Text> : null}
      {badge ? (
        <View style={[styles.badge, { backgroundColor: alpha(color ?? colors.accent, 0.2) }]}>
          <Text style={[styles.badgeText, { color: color ?? colors.accent }]}>{badge}</Text>
        </View>
      ) : null}
      <ChevronRight size={18} color={colors.text3} />
    </Pressable>
  );
}

export function Label({ children }: { children: string }) {
  return <Text variant="caption" style={{ marginTop: space.sm }}>{children.toUpperCase()}</Text>;
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  choice: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.s2, justifyContent: "center" },
  choiceOn: { backgroundColor: colors.accent },
  choiceText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  check: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: touch, paddingHorizontal: 4, borderRadius: radius.sm },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: colors.line2, alignItems: "center", justifyContent: "center" },
  nav: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: touch + 6, paddingHorizontal: 4, borderRadius: radius.sm },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12 },
});
