import { Download, ShieldCheck } from "lucide-react-native";
import { Modal, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { confirmUpdate, installUpdate, openInstallSettings, useUpdates } from "@/lib/updates";
import { FanMark } from "@/ui/fan-mark";
import { Button, ProgressBar, Text } from "@/ui/primitives";
import { colors, radius, space } from "@/ui/theme";

/**
 * Update prompts (Ougi 02, P02–P03): a banner when Android asks to confirm the install,
 * and a blocking screen when the site requires a newer build (minVersionCode).
 */
export function UpdateGate() {
  const { phase, required, progress, latest, message, needsPermission } = useUpdates();
  if (required && phase !== "current") {
    return (
      <Modal visible animationType="fade" statusBarTranslucent>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, justifyContent: "center", padding: space.xl, gap: space.xl }}>
          <View style={{ alignItems: "center", gap: space.md }}>
            <FanMark size={80} />
            <Text variant="hero" style={{ textAlign: "center" }}>Нужно обновление</Text>
            <Text variant="small" style={{ textAlign: "center" }}>
              Эта версия Ougi больше не работает с сервисами. Скачанная музыка и вход сохранятся.
            </Text>
          </View>
          {phase === "downloading" ? <ProgressBar value={progress} /> : null}
          {message ? <Text variant="small" style={{ color: colors.danger, textAlign: "center" }}>{message}</Text> : null}
          {phase === "confirm" ? (
            <Button kind="primary" icon={ShieldCheck} label="Подтвердить установку" onPress={confirmUpdate} />
          ) : (
            <Button kind="primary" icon={Download} label={latest ? `Установить ${latest.versionName}` : "Установить"}
              busy={phase === "downloading" || phase === "installing" || phase === "checking"} disabled={phase !== "ready" && phase !== "error"}
              onPress={() => void installUpdate(true)} />
          )}
        </SafeAreaView>
      </Modal>
    );
  }
  if (needsPermission && phase === "ready") {
    return (
      <SafeAreaView edges={["top"]} pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
        <Pressable onPress={openInstallSettings} accessibilityRole="button"
          accessibilityLabel="Обновление Ougi скачано. Разрешить установку обновлений"
          style={{ margin: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.accent, flexDirection: "row", alignItems: "center", gap: space.md }}>
          <ShieldCheck size={20} color={colors.accentInk} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: colors.accentInk }}>Обновление Ougi скачано</Text>
            <Text variant="small" style={{ color: colors.accentInk }}>
              Один раз разрешите установку: «Разрешить из этого источника». Дальше Ougi обновляется сам.
            </Text>
          </View>
        </Pressable>
      </SafeAreaView>
    );
  }
  if (phase !== "confirm") return null;
  return (
    <SafeAreaView edges={["top"]} pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
      <Pressable onPress={confirmUpdate} accessibilityRole="button" accessibilityLabel="Обновление Ougi готово. Подтвердить установку"
        style={{ margin: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.accent, flexDirection: "row", alignItems: "center", gap: space.md }}>
        <ShieldCheck size={20} color={colors.accentInk} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" style={{ color: colors.accentInk }}>Обновление Ougi готово</Text>
          <Text variant="small" style={{ color: colors.accentInk }}>Нажмите, чтобы подтвердить установку</Text>
        </View>
      </Pressable>
    </SafeAreaView>
  );
}
