import { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyRound, WifiOff } from "lucide-react-native";
import { useAuth } from "@/lib/auth";
import { signIn } from "@/lib/session";
import { useOffline } from "@/lib/offline";
import { Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";

/** «Нет сети — доступно только прослушивание» (P05); also a revoked sign-in and a silent server. */
export function OfflineBanner() {
  const online = useOffline(s => s.online);
  const network = useOffline(s => s.network);
  const serverDown = useOffline(s => s.serverDown);
  const expired = useAuth(s => s.expired);
  const [busy, setBusy] = useState(false);
  if (online) return null;
  const signInAgain = network && expired && !serverDown;
  const text = signInAgain ? "Вход отозван — доступно только прослушивание скачанного"
    : network && serverDown ? "Hibiki не отвечает — доступно только прослушивание скачанного"
      : "Нет сети — доступно только прослушивание скачанного";
  async function again() {
    setBusy(true);
    try { await signIn(); } catch (e) { toast(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const Icon = signInAgain ? KeyRound : WifiOff;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg,
      paddingVertical: 6, backgroundColor: "rgba(242,198,109,0.12)" }}>
      <Icon size={14} color={colors.warn} />
      <Text variant="small" style={{ color: colors.warn, flex: 1 }}>{text}</Text>
      {signInAgain ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={again} hitSlop={10}
          style={{ paddingHorizontal: space.md, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.warn, opacity: busy ? 0.6 : 1 }}>
          <Text variant="small" style={{ color: colors.bg, fontWeight: "600" }}>Войти</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
