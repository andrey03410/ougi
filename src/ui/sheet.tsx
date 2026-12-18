import { type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { IconButton, Text } from "./primitives";
import { colors, radius, space } from "./theme";

/** Bottom sheet: the native replacement for the site's popovers, drawers and modals. */
export function Sheet({ visible, onClose, title, children, footer, scroll = true, full }: {
  visible: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; scroll?: boolean; full?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Закрыть" />
        <View style={[styles.sheet, full && { height: "92%" }, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
          <View style={styles.grabber} />
          {title ? (
            <View style={styles.head}>
              <Text variant="title" numberOfLines={2} style={{ flex: 1 }}>{title}</Text>
              <IconButton icon={X} label="Закрыть" onPress={onClose} />
            </View>
          ) : null}
          {scroll ? (
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: space.lg, gap: space.md }}
              keyboardShouldPersistTaps="handled">{children}</ScrollView>
          ) : <View style={{ flex: full ? 1 : undefined, flexShrink: 1 }}>{children}</View>}
          {footer ? <View style={styles.foot}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "92%", backgroundColor: colors.pop,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line2, marginTop: 8 },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: space.lg, paddingRight: space.sm, paddingTop: space.sm, gap: space.sm },
  foot: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm },
});
