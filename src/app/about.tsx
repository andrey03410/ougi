import Constants from "expo-constants";
import { Stack } from "expo-router";
import { Download, RefreshCw, ShieldCheck } from "lucide-react-native";
import { View } from "react-native";
import { installsSilently } from "ougi-updater";
import { getOugiUrl } from "@/lib/config";
import { checkForUpdates, confirmUpdate, installUpdate, openInstallSettings, useUpdates } from "@/lib/updates";
import { Group, Hint, ScrollBody, Stat } from "@/features/settings/ui";
import { Button, ProgressBar, Text } from "@/ui/primitives";
import { space } from "@/ui/theme";

const PHASE: Record<string, string> = {
  idle: "Ещё не проверялось",
  checking: "Проверяем…",
  current: "Установлена последняя версия",
  downloading: "Скачиваем обновление",
  ready: "Обновление скачано — установится, когда приложение свёрнуто и ничего не играет",
  installing: "Устанавливаем…",
  confirm: "Обновление скачано — подтвердите установку",
  "waiting-network": "Ждём Wi‑Fi для скачивания обновления",
  error: "Ошибка",
  unsupported: "На iPhone обновления приходят только новой сборкой",
};

/** «О приложении»: version and self-update (Ougi 02, P02). */
export default function AboutScreen() {
  const state = useUpdates();
  const version = Constants.expoConfig?.version ?? "—";
  const busy = state.phase === "checking" || state.phase === "downloading" || state.phase === "installing";
  return (
    <>
      <Stack.Screen options={{ title: "О приложении" }} />
      <ScrollBody>
        <Group title="Ougi">
          <View style={{ padding: space.lg, gap: space.sm }}>
            <Stat label="Версия" value={state.installed ? `${version} (${state.installed})` : version} strong />
            <Stat label="На сайте" value={state.latest ? state.latest.versionName : "—"} />
            <Stat label="Сайт" value={getOugiUrl().replace(/^https?:\/\//, "")} />
          </View>
        </Group>
        <Group title="Обновления" footer={state.phase === "unsupported" ? undefined : `Ougi сам скачивает новую версию с сайта${installsSilently() ? " и ставит её, когда свёрнут" : "; установку нужно подтвердить"}. Скачанная музыка и вход сохраняются.`}>
          <View style={{ padding: space.lg, gap: space.md }}>
            <Text variant="bodyStrong">{PHASE[state.phase] ?? state.phase}</Text>
            {state.phase === "downloading" ? <ProgressBar value={state.progress} /> : null}
            {state.message ? <Hint tone="err">{state.message}</Hint> : null}
            {state.required ? <Hint tone="warn">Эта версия устарела: сервисы ждут новую. Установите обновление.</Hint> : null}
            {state.phase === "unsupported" ? null : state.phase === "confirm" ? (
              <Button kind="primary" icon={ShieldCheck} label="Подтвердить установку" onPress={confirmUpdate} />
            ) : state.phase === "ready" || (state.phase === "error" && state.latest) ? (
              <Button kind="primary" icon={Download} label="Установить сейчас" onPress={() => void installUpdate(true)} />
            ) : (
              <Button kind="subtle" icon={RefreshCw} label="Проверить" busy={busy} disabled={busy} onPress={() => void checkForUpdates(true)} />
            )}
            {state.needsPermission ? (
              <>
                <Hint tone="warn">Один раз разрешите Ougi устанавливать обновления: «Разрешить из этого источника».</Hint>
                <Button kind="ghost" label="Открыть разрешение" onPress={openInstallSettings} />
              </>
            ) : null}
          </View>
        </Group>
      </ScrollBody>
    </>
  );
}
