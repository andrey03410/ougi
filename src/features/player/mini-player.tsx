import { router } from "expo-router";
import { Pause, Play, SkipForward } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { localCopy } from "@/lib/offline";
import { next, toggle, useCurrent, usePlayer } from "@/lib/player";
import { Cover, IconButton, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";

/** Mini player above the tab bar; a tap opens the full player. */
export function MiniPlayer() {
  const entry = useCurrent();
  const playing = usePlayer(s => s.playing);
  const position = usePlayer(s => s.position);
  const duration = usePlayer(s => s.duration);
  const error = usePlayer(s => s.error);
  if (!entry) return null;
  const progress = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <Pressable onPress={() => router.push("/player")} accessibilityRole="button" accessibilityLabel={`Открыть плеер: ${entry.title}`}
      style={styles.wrap}>
      <View style={styles.row}>
        <Cover uri={localCopy(entry.id)?.artwork ?? entry.artwork} seed={entry.title} size={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>{entry.title}</Text>
          <Text variant="small" numberOfLines={1} style={error ? { color: colors.danger } : undefined}>{error ?? entry.subtitle ?? ""}</Text>
        </View>
        <IconButton icon={playing ? Pause : Play} label={playing ? "Пауза" : "Играть"} onPress={toggle} />
        <IconButton icon={SkipForward} label="Следующая" onPress={next} />
      </View>
      <View style={styles.track}><View style={[styles.fill, { width: `${progress * 100}%` }]} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bgRaised, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingLeft: space.md, paddingRight: space.xs, height: 60 },
  track: { height: 2, backgroundColor: colors.s2 },
  fill: { height: 2, backgroundColor: colors.accent },
});
