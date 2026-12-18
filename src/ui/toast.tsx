import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";
import { Text } from "./primitives";
import { colors, fonts, radius, space } from "./theme";

type Toast = { id: number; text: string; tone?: "info" | "error"; action?: { label: string; run: () => void } };
const useToasts = create<{ toast: Toast | null }>(() => ({ toast: null }));
let seq = 0;

export function toast(text: string, options: Omit<Toast, "id" | "text"> = {}) {
  useToasts.setState({ toast: { id: ++seq, text, ...options } });
}
export function toastError(error: unknown) {
  toast(error instanceof Error ? error.message : String(error), { tone: "error" });
}

/** Light toast at the bottom, as on the site; sits above the mini player. */
export function ToastHost({ bottom = 0 }: { bottom?: number }) {
  const current = useToasts(s => s.toast);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => useToasts.setState(s => (s.toast?.id === current.id ? { toast: null } : s)), current.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [current]);
  if (!current) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottom + insets.bottom + space.md }]}>
      <View style={[styles.toast, current.tone === "error" && { backgroundColor: "#ffd9de" }]} accessibilityLiveRegion="polite">
        <Text style={styles.text}>{current.text}</Text>
        {current.action ? (
          <Pressable onPress={() => { current.action!.run(); useToasts.setState({ toast: null }); }} hitSlop={8}>
            <Text style={styles.action}>{current.action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: space.lg, right: space.lg, alignItems: "center" },
  toast: { backgroundColor: colors.text, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.md,
    flexDirection: "row", alignItems: "center", gap: space.md, maxWidth: 520 },
  text: { color: colors.ink, fontFamily: fonts.medium, fontSize: 14, flexShrink: 1 },
  action: { color: "#5b3fd6", fontFamily: fonts.semibold, fontSize: 14 },
});
