import { router, Stack } from "expo-router";
import { Bot, FolderOpen, HardDrive, History, Link2, MonitorPlay, Server, ShieldCheck, Smartphone, UserRound } from "lucide-react-native";
import { View } from "react-native";
import { getServer } from "@/lib/config";
import { useAuth } from "@/lib/auth";
import { useKaname } from "@/features/settings/api";
import { Group, NavRow, ScrollBody, styles } from "@/features/settings/ui";
import { Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";

/** The site's SettingsPage: its tabs become pushed screens. */
export default function SettingsScreen() {
  const { isAdmin } = useKaname();
  const login = useAuth(s => s.user?.login);
  return (
    <>
      <Stack.Screen options={{ title: "Настройки" }} />
      <ScrollBody>
        <Text variant="small">Хранилище, ссылки, агент и перенос медиатеки.</Text>
        <Group title="Hibiki">
          <NavRow icon={HardDrive} title="Хранилище" subtitle="Занятое место и архивы импортов" onPress={() => router.push("/settings/storage")} />
          <NavRow icon={MonitorPlay} title="YouTube" subtitle="Синхронизация плейлистов — в разделе «Импорт»" onPress={() => router.push("/import")} />
          <NavRow icon={History} title="История" subtitle="Запись истории, журнал, очистка" onPress={() => router.push("/history")} />
          <NavRow icon={Link2} title="Мои ссылки" subtitle="Срок, доступ и отзыв ссылок" onPress={() => router.push("/sharing")} />
          <NavRow icon={Bot} title="ИИ-агент (MCP)" subtitle="Адрес MCP и личные токены" onPress={() => router.push("/settings/agent")} />
          <NavRow icon={Smartphone} title="Устройства" subtitle="Телефоны с приложением Ougi" onPress={() => router.push("/settings/devices")} />
          <NavRow icon={FolderOpen} title="Перенос" subtitle="Резервные копии, подборки, импорт копии" onPress={() => router.push("/settings/transfer")} />
          <NavRow icon={UserRound} title="Аккаунт" subtitle={login ? `${login} · Kaname и квоты` : "Kaname и квоты"} onPress={() => router.push("/settings/account")} />
          {isAdmin ? <NavRow icon={ShieldCheck} title="Администрирование" onPress={() => router.push("/settings/admin")} /> : null}
        </Group>
        <Group title="Сервер" footer="Адрес выбирается при входе. Чтобы подключиться к другому серверу, выйдите и войдите заново.">
          <View style={[styles.nav, { minHeight: 56 }]}>
            <View style={styles.navIcon}><Server size={19} color={colors.text2} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="caption">АДРЕС HIBIKI</Text>
              <Text variant="bodyStrong" selectable numberOfLines={2}>{getServer()}</Text>
            </View>
          </View>
        </Group>
        <View style={{ height: space.sm }} />
      </ScrollBody>
    </>
  );
}
