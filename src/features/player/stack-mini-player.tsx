import { useSegments } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MiniPlayer } from "@/features/player/mini-player";
import { useCurrent } from "@/lib/player";
import { colors } from "@/ui/theme";

/** The mini player under pushed screens (a playlist, a record, settings): the tabs and the full player draw their own. */
export function StackMiniPlayer() {
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const entry = useCurrent();
  const first = segments[0];
  if (!entry || !first || first === "(tabs)" || first === "player" || first === "login") return null;
  return (
    <View style={{ backgroundColor: colors.bg, paddingBottom: insets.bottom }}>
      <MiniPlayer />
    </View>
  );
}
