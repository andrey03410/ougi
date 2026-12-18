import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import type { LucideIcon } from "lucide-react-native";
import { X } from "lucide-react-native";
import { type ReactNode, useEffect, useRef } from "react";
import {
  ActivityIndicator, Animated, Pressable, type PressableProps, StyleSheet, Text as RNText,
  type TextProps, TextInput, type TextInputProps, View, type ViewProps, type ViewStyle, type StyleProp,
} from "react-native";
import { absoluteUrl } from "@/lib/config";
import { authHeaders } from "@/lib/api";
import { alpha, colors, fonts, radius, space, touch, type as typography } from "./theme";
import { generativeCover, tagColor } from "./tag-colors";

type Variant = keyof typeof typography;

export function Text({ variant = "body", style, ...props }: TextProps & { variant?: Variant }) {
  return <RNText {...props} style={[typography[variant], style]} />;
}

export function Screen({ children, style, ...props }: ViewProps) {
  return <View {...props} style={[{ flex: 1, backgroundColor: colors.bg }, style]}>{children}</View>;
}

type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  label: string;
  icon?: LucideIcon;
  kind?: "primary" | "subtle" | "danger" | "ghost";
  compact?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, icon: Icon, kind = "subtle", compact, busy, disabled, style, ...props }: ButtonProps) {
  const fg = kind === "primary" ? colors.accentInk : kind === "danger" ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      {...props}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        kind === "primary" && { backgroundColor: colors.accent },
        kind === "subtle" && { backgroundColor: colors.s2 },
        kind === "danger" && { backgroundColor: alpha(colors.danger, 0.12) },
        kind === "ghost" && { backgroundColor: "transparent" },
        (disabled || busy) && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.85 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : Icon ? <Icon size={compact ? 16 : 18} color={fg} /> : null}
      <RNText numberOfLines={1} style={[styles.buttonText, { color: fg }, compact && { fontSize: 13 }]}>{label}</RNText>
    </Pressable>
  );
}

export function IconButton({ icon: Icon, label, size = 22, color = colors.text, active, style, ...props }:
  Omit<PressableProps, "style"> & { icon: LucideIcon; label: string; size?: number; color?: string; active?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      {...props}
      style={({ pressed }) => [styles.iconButton, active && { backgroundColor: alpha(colors.accent, 0.16) },
        props.disabled && { opacity: 0.4 }, pressed && { backgroundColor: colors.s2 }, style]}
    >
      <Icon size={size} color={active ? colors.accent : color} />
    </Pressable>
  );
}

export function TagChip({ tag, state = "view", onPress, onRemove, large }: {
  tag: { name: string; label?: string | null; color?: string | null; group?: string | null };
  state?: "view" | "off" | "on" | "part";
  onPress?: () => void;
  onRemove?: () => void;
  large?: boolean;
}) {
  const c = tagColor(tag);
  const on = state === "on";
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityState={onPress ? { selected: on } : undefined}
      style={({ pressed }) => [
        styles.chip, large && { height: 32, paddingHorizontal: 12 },
        { backgroundColor: on ? c : state === "part" ? alpha(c, 0.32) : alpha(c, state === "off" ? 0.08 : 0.14),
          borderColor: alpha(c, state === "off" ? 0.28 : 0.0) },
        pressed && { opacity: 0.75 },
      ]}
    >
      <RNText numberOfLines={1} style={[styles.chipText, { color: on ? colors.accentInk : c }, large && { fontSize: 14 }]}>
        {tag.label || tag.name}
      </RNText>
      {onRemove && (
        <Pressable hitSlop={10} onPress={onRemove} accessibilityLabel={`Убрать ${tag.name}`}>
          <X size={12} color={on ? colors.accentInk : c} />
        </Pressable>
      )}
    </Pressable>
  );
}

export function Pill({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "ok" | "err" | "warn" | "acc" }) {
  const c = tone === "ok" ? colors.ok : tone === "err" ? colors.danger : tone === "warn" ? colors.warn : tone === "acc" ? colors.accent : colors.text2;
  return (
    <View style={[styles.pill, { backgroundColor: alpha(c, 0.14) }]}>
      <RNText style={[styles.pillText, { color: c }]} numberOfLines={1}>{label}</RNText>
    </View>
  );
}

export function QualityBadge({ quality }: { quality?: { label?: string; class?: string } | null }) {
  if (!quality?.label) return null;
  const c = quality.class === "hires" ? colors.accent : quality.class === "lossless" ? colors.ok : colors.text3;
  return (
    <View style={[styles.quality, { borderColor: alpha(c, 0.5) }]}>
      <RNText style={[styles.qualityText, { color: c }]}>{quality.label}</RNText>
    </View>
  );
}

export function Cover({ uri, seed, size = 48, rounded = radius.sm, dimmed, children }: {
  uri?: string | null; seed: string; size?: number; rounded?: number; dimmed?: boolean; children?: ReactNode;
}) {
  const gen = generativeCover(seed);
  return (
    <View style={{ width: size, height: size, borderRadius: rounded, overflow: "hidden", opacity: dimmed ? 0.4 : 1 }}>
      <LinearGradient colors={gen.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        <RNText style={{ fontFamily: fonts.display, color: "rgba(255,255,255,0.85)", fontSize: Math.max(11, size * 0.32) }}>
          {gen.monogram}
        </RNText>
      </View>
      {uri ? (
        <Image
          source={uri.startsWith("file:") ? { uri } : { uri: absoluteUrl(uri), headers: authHeaders() }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={180}
          cachePolicy="disk"
          recyclingKey={uri}
        />
      ) : null}
      {children}
    </View>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text variant="caption">{label.toUpperCase()}</Text> : null}
      <TextInput
        placeholderTextColor={colors.text4}
        selectionColor={colors.accent}
        {...props}
        style={[styles.field, props.multiline && { minHeight: 96, textAlignVertical: "top", paddingTop: 12 }, style]}
      />
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map(option => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} onPress={() => onChange(option.value)} accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[styles.segment, on && { backgroundColor: colors.s3 }]}>
            <RNText style={[styles.segmentText, on && { color: colors.text }]} numberOfLines={1}>{option.label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Skeleton({ width, height, style }: { width?: number | `${number}%`; height: number; style?: StyleProp<ViewStyle> }) {
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.8, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.4, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ width: width ?? "100%", height, borderRadius: radius.sm, backgroundColor: colors.s2, opacity: pulse }, style]} />;
}

export function ProgressRing({ value, size = 22 }: { value: number; size?: number }) {
  const done = value >= 1;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2.5,
      borderColor: done ? colors.ok : alpha(colors.accent, 0.25), alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: Math.max(2, (size - 8) * Math.min(1, value)), height: Math.max(2, (size - 8) * Math.min(1, value)),
        borderRadius: size, backgroundColor: done ? colors.ok : colors.accent }} />
    </View>
  );
}

export function ProgressBar({ value, color = colors.accent, height = 4 }: { value: number; color?: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: height, backgroundColor: colors.s2, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height, backgroundColor: color }} />
    </View>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ padding: space.xl, alignItems: "center", gap: space.sm }}>
      <Text variant="heading" style={{ textAlign: "center" }}>{title}</Text>
      {text ? <Text variant="small" style={{ textAlign: "center" }}>{text}</Text> : null}
      {action}
    </View>
  );
}

export function Section({ title, right, children, style }: { title?: string; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: space.sm }, style]}>
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text variant="caption">{title.toUpperCase()}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Card({ children, style, ...props }: ViewProps) {
  return <View {...props} style={[{ backgroundColor: colors.bgRaised, borderRadius: radius.lg, padding: space.lg, gap: space.md }, style]}>{children}</View>;
}

export function Row({ title, subtitle, left, right, onPress, onLongPress, dimmed, style }: {
  title: string; subtitle?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; onLongPress?: () => void;
  dimmed?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.s1 }, style]}>
      {left}
      <View style={{ flex: 1, minWidth: 0, opacity: dimmed ? 0.45 : 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>{title}</Text>
        {subtitle ? <Text variant="small" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  button: { minHeight: touch, paddingHorizontal: space.lg, borderRadius: radius.md, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: space.sm },
  buttonCompact: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.sm },
  buttonText: { fontFamily: fonts.semibold, fontSize: 15 },
  iconButton: { width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center" },
  chip: { height: 28, paddingHorizontal: 10, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6,
    borderWidth: 1, maxWidth: 240 },
  chipText: { fontFamily: fonts.medium, fontSize: 13 },
  pill: { paddingHorizontal: 8, height: 22, borderRadius: radius.pill, justifyContent: "center", alignSelf: "flex-start" },
  pillText: { fontFamily: fonts.medium, fontSize: 12 },
  quality: { height: 20, paddingHorizontal: 6, borderRadius: radius.xs, borderWidth: 1, justifyContent: "center" },
  qualityText: { fontFamily: fonts.semibold, fontSize: 11, fontVariant: ["tabular-nums"] },
  field: { minHeight: touch, borderRadius: radius.md, backgroundColor: colors.s2, paddingHorizontal: space.md,
    color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
  segmented: { flexDirection: "row", backgroundColor: colors.s1, borderRadius: radius.md, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 36, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  segmentText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text3 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, minHeight: 60, paddingVertical: space.sm },
});
