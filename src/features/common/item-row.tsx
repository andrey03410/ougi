import { AudioLines, CheckCircle2, CircleDashed, Film, Heart, MonitorPlay, Play } from "lucide-react-native";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useCurrent, usePlayer } from "@/lib/player";
import { localCopy, useOffline } from "@/lib/offline";
import { formatDuration } from "@/lib/format";
import { Cover, QualityBadge, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";

export type RowItem = {
  id: string;
  title: string;
  subtitle?: string;
  kind: "audio" | "video";
  duration: number | null;
  artwork?: string | null;
  quality?: { label?: string; class?: string } | null;
  favorite?: boolean;
  /** Only a YouTube link, no own file. */
  youtubeOnly?: boolean;
  /** Has an own file that can be played or downloaded. */
  playable?: boolean;
};

/** One record in any list: cover, title, subtitle, quality, download state; dimmed when it cannot play offline. */
export const ItemRow = memo(function ItemRow({ item, onPress, onLongPress, selected, right, index }: {
  item: RowItem; onPress?: () => void; onLongPress?: () => void; selected?: boolean; right?: React.ReactNode; index?: number;
}) {
  const current = useCurrent();
  const playing = usePlayer(s => s.playing);
  const offline = useOffline(s => s.items[item.id]);
  const online = useOffline(s => s.online);
  // Re-read on every change of this record's download state (the subscription above).
  const localArtwork = offline ? localCopy(item.id)?.artwork : undefined;
  const unavailable = !online && offline?.state !== "done";
  const isCurrent = current?.id === item.id;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.row, selected && { backgroundColor: "rgba(185,164,255,0.12)" }, pressed && { backgroundColor: colors.s1 }]}
    >
      <Cover uri={localArtwork ?? item.artwork} seed={item.title} size={48} dimmed={unavailable}>
        {isCurrent ? (
          <View style={styles.nowPlaying}>
            {playing ? <AudioLines size={22} color={colors.text} accessibilityLabel="Играет" /> : <Play size={20} color={colors.text} fill={colors.text} accessibilityLabel="На паузе" />}
          </View>
        ) : null}
      </Cover>
      <View style={{ flex: 1, minWidth: 0, opacity: unavailable ? 0.42 : 1 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={isCurrent ? { color: colors.accent } : undefined}>
          {index !== undefined ? `${index + 1}. ` : ""}{item.title}
        </Text>
        <View style={styles.meta}>
          {item.kind === "video" ? <Film size={13} color={colors.text3} /> : null}
          {item.youtubeOnly ? <MonitorPlay size={13} color={colors.text3} /> : null}
          {item.favorite ? <Heart size={12} color={colors.danger} fill={colors.danger} /> : null}
          <Text variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
            {[item.subtitle, formatDuration(item.duration)].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </View>
      <View style={styles.right}>
        <QualityBadge quality={item.quality} />
        {offline?.holders ? (
          offline.state === "done" ? <CheckCircle2 size={16} color={colors.ok} accessibilityLabel="Скачано" /> :
          offline.state === "unavailable" ? <MonitorPlay size={16} color={colors.text4} accessibilityLabel="Недоступно офлайн" /> :
          <CircleDashed size={16} color={offline.state === "failed" ? colors.danger : colors.accent} accessibilityLabel="Скачивается" />
        ) : null}
        {right}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, height: 68 },
  meta: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  right: { flexDirection: "row", alignItems: "center", gap: space.sm },
  nowPlaying: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
});
