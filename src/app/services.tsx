import { router, Stack } from "expo-router";
import { ChevronRight, Clapperboard, Gamepad2, LogOut, type LucideIcon, MessagesSquare, Music } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { openService, refreshServices, type Service, type ServiceId, useServices } from "@/lib/services";
import { signOut } from "@/lib/session";
import { confirm } from "@/ui/confirm";
import { Button, Pill, Text } from "@/ui/primitives";
import { toastError } from "@/ui/toast";
import { colors, radius, space } from "@/ui/theme";

const LOOK: Record<ServiceId, { icon: LucideIcon; tint: string; about: string }> = {
  hibiki: { icon: Music, tint: colors.accent, about: "Медиатека, плейлисты и музыка без сети" },
  tsudoi: { icon: MessagesSquare, tint: "#8fb5ff", about: "Мессенджер" },
  asobiba: { icon: Gamepad2, tint: "#7fd6b9", about: "Мини-игры" },
  douga: { icon: Clapperboard, tint: "#f4a8c3", about: "Видео" },
};

/** Fallback while the list was never loaded: the services Ougi knows about. */
const KNOWN: Service[] = [
  { id: "hibiki", title: "Hibiki", url: null, state: "available" },
  { id: "tsudoi", title: "Tsudoi", url: null, state: "soon" },
  { id: "asobiba", title: "Asobiba", url: null, state: "soon" },
  { id: "douga", title: "Douga", url: null, state: "soon" },
];

/** Home of the aggregator (Ougi 02, О5): services of the Kaname account; only Hibiki opens for now. */
export default function ServicesScreen() {
  const me = useServices(s => s.me);
  const login = me?.login ?? useAuth.getState().user?.login ?? "";
  const online = useOnline();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (online) refreshServices().catch(() => undefined); }, [online]);

  function open(service: Service) {
    if (service.state !== "available") return;
    openService(service.id);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }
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
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: "Сервисы" }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}>
        <Text variant="small">{login ? `Kaname · ${login}` : "Kaname"}{online ? "" : " · нет сети, список из памяти"}</Text>
        {(me?.services ?? KNOWN).map(service => <ServiceCard key={service.id} service={service} onPress={() => open(service)} />)}
        <View style={{ height: space.lg }} />
        <Button kind="ghost" icon={LogOut} label={leaving ? "Выходим…" : "Выйти"} disabled={leaving} onPress={() => void leave()} />
      </ScrollView>
    </SafeAreaView>
  );
}

function ServiceCard({ service, onPress }: { service: Service; onPress: () => void }) {
  const look = LOOK[service.id];
  const Icon = look.icon;
  const available = service.state === "available";
  const status = service.state === "soon" ? "Появится позже" : service.state === "denied" ? "Нет доступа" : null;
  return (
    <Pressable onPress={onPress} disabled={!available} accessibilityRole="button"
      accessibilityState={{ disabled: !available }}
      accessibilityLabel={`${service.title}. ${status ?? look.about}`}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 76, padding: space.lg,
        borderRadius: radius.lg, backgroundColor: pressed ? colors.pop : colors.bgRaised, opacity: available ? 1 : 0.55,
      })}>
      <View style={{ width: 48, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: `${look.tint}22` }}>
        <Icon size={24} color={look.tint} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="title" numberOfLines={1}>{service.title}</Text>
        <Text variant="small" numberOfLines={2}>{look.about}</Text>
      </View>
      {status ? <Pill label={status} tone={service.state === "denied" ? "err" : "neutral"} /> : <ChevronRight size={20} color={colors.text3} />}
    </Pressable>
  );
}
