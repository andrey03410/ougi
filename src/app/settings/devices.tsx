import { Stack } from "expo-router";
import { Smartphone } from "lucide-react-native";
import { View } from "react-native";
import { deviceName } from "@/lib/auth";
import { useCanEdit, useOnline } from "@/lib/offline";
import { shortDate, shortDateTime } from "@/features/settings/api";
import { useRevokeToken, useTokens } from "@/features/settings/tokens";
import { ErrorState, Group, Hint, LoadingRows, NeedNetwork, ScrollBody, styles } from "@/features/settings/ui";
import { Button, Pill, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { colors, space } from "@/ui/theme";

/** «Устройства» (Hibiki 34): device tokens of the Ougi app, each can be disconnected. */
export default function DevicesScreen() {
  const online = useOnline();
  const canEdit = useCanEdit();
  const { query, devices } = useTokens();
  const revoke = useRevokeToken("Устройство отключено. Приложению на нём нужно будет войти заново.");
  const thisName = deviceName();

  async function ask(id: string, name: string) {
    const self = name === thisName;
    const ok = await confirm(`Отключить ${name}?`,
      self ? "Похоже, это этот телефон: после отключения приложение попросит войти снова. Скачанное останется."
        : "Приложению на этом устройстве нужно будет войти заново.", "Отключить");
    if (ok) revoke.mutate(id);
  }

  return (
    <>
      <Stack.Screen options={{ title: "Устройства" }} />
      {!online && !query.data ? <NeedNetwork /> : (
        <ScrollBody refreshing={query.isRefetching} onRefresh={online ? () => void query.refetch() : undefined}>
          <Text variant="small">Телефоны, где вы вошли в приложение Ougi. Отключите тот, что потерян или больше не нужен.</Text>
          <Group title={query.error ? "Подключённые устройства" : `Подключённые устройства · ${devices.length} активно`}>
            {query.isLoading ? <View style={{ padding: space.lg }}><LoadingRows count={2} /></View> : null}
            {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
            {devices.map(device => (
              <View key={device.id} style={styles.nav}>
                <View style={styles.navIcon}><Smartphone size={17} color={colors.text2} /></View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={2}>{device.name}</Text>
                  <Text variant="small">
                    Подключено {shortDate(device.createdAt)}
                    {device.lastUsedAt ? ` · активность ${shortDateTime(device.lastUsedAt)}` : ""}
                  </Text>
                  {device.name === thisName ? <Pill label="Похоже, это устройство" tone="acc" /> : null}
                </View>
                <Button label="Отключить" compact disabled={!canEdit || revoke.isPending}
                  accessibilityLabel={`Отключить ${device.name}`} onPress={() => void ask(device.id, device.name)} />
              </View>
            ))}
            {query.data && !devices.length ? (
              <View style={{ padding: space.lg }}>
                <Hint>Пока нет устройств. Войдите в приложении Ougi на телефоне — он появится здесь.</Hint>
              </View>
            ) : null}
          </Group>
          {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
        </ScrollBody>
      )}
    </>
  );
}
