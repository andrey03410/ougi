import { ListMusic, Sparkles, MonitorPlay } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { localCopy, useOffline } from "@/lib/offline";
import { Cover, Text } from "@/ui/primitives";
import { colors, fonts, radius } from "@/ui/theme";
import { kindLabel } from "./model";

/** Cover of a playlist: published artwork (coverUrls), else a downloaded record's artwork, else the generated cover. */
export function PlaylistCover({ id, title, uri, size, rounded = radius.md }: {
  id: string; title: string; uri?: string | null; size: number; rounded?: number;
}) {
  const ids = useOffline(s => s.playlistIds[id]);
  const online = useOffline(s => s.online);
  const snapshot = useOffline(s => s.snapshot);
  let source = online ? uri : null;
  if (!source && ids) {
    for (const itemId of ids.slice(0, 40)) {
      const local = localCopy(itemId)?.artwork;
      if (local) { source = local; break; }
      if (online && snapshot[itemId]?.artworkPath) { source = snapshot[itemId]!.artworkPath; break; }
    }
  }
  return <Cover uri={source ?? uri ?? null} seed={title} size={size} rounded={rounded} />;
}

export function KindBadge({ playlist, detail }: { playlist: { youtubeLinked?: boolean; manual: boolean }; detail?: boolean }) {
  const Icon = playlist.youtubeLinked ? MonitorPlay : playlist.manual ? ListMusic : Sparkles;
  return (
    <View style={styles.badge}>
      <Icon size={11} color={colors.text} />
      <Text style={styles.badgeText} numberOfLines={1}>{kindLabel(playlist, detail)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, height: 20, borderRadius: radius.pill,
    backgroundColor: "rgba(11,10,15,0.62)", alignSelf: "flex-start" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.5, color: colors.text },
});
