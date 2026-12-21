import Constants from "expo-constants";
import { router } from "expo-router";
import { Download, History, Info, LayoutGrid, Link2, LogOut, Settings2, ShieldCheck, Tags, Upload } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { signOut } from "@/lib/session";
import { getServer } from "@/lib/config";
import { useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { useActiveJobs, useKaname, roleNames } from "@/features/settings/api";
import { Group, Hint, NavRow } from "@/features/settings/ui";
import { Pill, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toastError } from "@/ui/toast";
import { colors, fonts, space } from "@/ui/theme";

/** «Ещё»: the site's sidebar bottom and phone «Ещё» sheet — account, sections, sign-out. */
export default function MoreScreen() {
  const user = useAuth(s => s.user);
  const expired = useAuth(s => s.expired);
  const online = useOnline();
  const activeJobs = useActiveJobs();
  const { kaname, account, isAdmin } = useKaname();
  const [leaving, setLeaving] = useState(false);
  const login = user?.login ?? "—";
  const version = Constants.expoConfig?.version ?? "—";

  async function leave() {
    const ok = await confirm("Выйти из Ougi?",
      "Вход этого телефона в Kaname будет завершён. Скачанные записи останутся до явного удаления.", "Выйти");
    if (!ok) return;
    setLeaving(true);
    try {
      await signOut();
      queryClient.clear();
    } catch (error) {
      toastError(error);
      setLeaving(false);
    }
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl }}>
        <Text variant="hero">Ещё</Text>

        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={{ color: colors.accentInk, fontFamily: fonts.display, fontSize: 22 }}>{login.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="title" numberOfLines={1}>{login}</Text>
            <Text variant="small">
              {kaname && account.data ? `${roleNames[account.data.role]} · Kaname` : "Личный аккаунт"}
            </Text>
          </View>
          {expired ? <Pill label="Нужен вход" tone="err" /> : online ? <Pill label="Подключён" tone="ok" /> : <Pill label="Нет сети" tone="warn" />}
        </View>

        <Group title="Медиатека">
          <NavRow icon={Tags} title="Теги" subtitle="Группы, цвета, псевдонимы, архив" onPress={() => router.push("/tags")} />
          <NavRow icon={Upload} title="Импорт" subtitle="YouTube и файлы с телефона" onPress={() => router.push("/import")} />
          <NavRow icon={Download} title="Задания" subtitle={activeJobs ? `Выполняется: ${activeJobs}` : "Импорт, загрузки, экспорт"}
            badge={activeJobs} onPress={() => router.push("/jobs")} />
          <NavRow icon={History} title="История прослушиваний" subtitle="Журнал и сводка" onPress={() => router.push("/history")} />
          <NavRow icon={Link2} title="Ссылки и доступ" subtitle="Мои ссылки и сохранённые общие плейлисты" onPress={() => router.push("/sharing")} />
        </Group>

        <Group title="Приложение">
          <NavRow icon={LayoutGrid} title="Все сервисы" subtitle="Hibiki и другие сервисы Kaname" onPress={() => router.push("/services")} />
          <NavRow icon={Settings2} title="Настройки" subtitle="Хранилище, агент, перенос, аккаунт" onPress={() => router.push("/settings")} />
          <NavRow icon={Info} title="О приложении" subtitle="Версия и обновления" onPress={() => router.push("/about")} />
          {isAdmin ? (
            <NavRow icon={ShieldCheck} title="Администрирование" subtitle="Пользователи и задания площадки"
              onPress={() => router.push("/settings/admin")} />
          ) : null}
          <NavRow icon={LogOut} title={leaving ? "Выходим…" : "Выйти"} danger disabled={leaving} onPress={() => void leave()} />
        </Group>

        <View style={{ gap: 4, paddingHorizontal: space.xs }}>
          <Hint>Сервер: {getServer()}</Hint>
          <Hint>Ougi {version} · Hibiki · вход через Kaname</Hint>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
