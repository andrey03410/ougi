import { WifiOff } from "lucide-react-native";
import { View } from "react-native";
import { useOffline } from "@/lib/offline";
import { Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";

/** «Нет сети — доступно только прослушивание» (P05). */
export function OfflineBanner() {
  const online = useOffline(s => s.online);
  const serverDown = useOffline(s => s.serverDown && s.network);
  if (online) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg,
      paddingVertical: 6, backgroundColor: "rgba(242,198,109,0.12)" }}>
      <WifiOff size={14} color={colors.warn} />
      <Text variant="small" style={{ color: colors.warn }}>
        {serverDown ? "Hibiki не отвечает — доступно только прослушивание скачанного" : "Нет сети — доступно только прослушивание скачанного"}
      </Text>
    </View>
  );
}
