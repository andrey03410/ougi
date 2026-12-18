import { Stack } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/lib/auth";
import { getServer } from "@/lib/config";
import { useOnline } from "@/lib/offline";
import { useKaname } from "@/features/settings/api";
import { KanameCard } from "@/features/settings/kaname-card";
import { ErrorState, Hint, LoadingRows, ScrollBody } from "@/features/settings/ui";
import { Card, Pill, Text } from "@/ui/primitives";
import { colors, fonts, space } from "@/ui/theme";

/** «Аккаунт» of the site's settings, with the Kaname card when Hibiki runs under Kaname. */
export default function AccountScreen() {
  const user = useAuth(s => s.user);
  const expired = useAuth(s => s.expired);
  const online = useOnline();
  const { kaname, account } = useKaname();
  const login = user?.login ?? "—";
  return (
    <>
      <Stack.Screen options={{ title: "Аккаунт" }} />
      <ScrollBody refreshing={account.isRefetching} onRefresh={kaname ? () => void account.refetch() : undefined}>
        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: colors.accentInk, fontFamily: fonts.display, fontSize: 18 }}>{login.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="title" numberOfLines={1}>{login}</Text>
              <Text variant="small">Личный аккаунт в вашей установке Hibiki</Text>
            </View>
            {expired ? <Pill label="Нужен вход" tone="err" /> : online ? <Pill label="Подключён" tone="ok" /> : <Pill label="Нет сети" tone="warn" />}
          </View>
          <Hint>Сервер: {getServer()}</Hint>
          <Hint>Положение в очереди, перемешивание и повтор сохраняются на телефоне автоматически.</Hint>
        </Card>
        {kaname ? (
          account.data ? <KanameCard account={account.data} />
            : account.error ? <ErrorState error={account.error} onRetry={() => void account.refetch()} />
            : <LoadingRows count={3} height={24} />
        ) : null}
        {!online ? <Hint tone="warn">Нет сети — сведения Kaname обновятся при подключении.</Hint> : null}
      </ScrollBody>
    </>
  );
}
