import { Link2, MoreVertical, NotebookPen, Play } from "lucide-react-native";
import { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import type { PlaylistSummaryDto, SavedSharedPlaylistDto } from "@/lib/hibiki/contracts";
import { mediaWord } from "@/lib/format";
import { useOffline } from "@/lib/offline";
import { usePlayer } from "@/lib/player";
import { Cover, IconButton, Text } from "@/ui/primitives";
import { alpha, colors, radius, space } from "@/ui/theme";
import { KindBadge, PlaylistCover } from "./cover";
import { sharedCount } from "./model";

/** Catalog card (site PlaylistCard): cover with ▶, type, title, count; a tap opens the playlist. */
export const PlaylistCard = memo(function PlaylistCard({ playlist, width, hasNote, busy, onOpen, onPlay, onMore }: {
  playlist: PlaylistSummaryDto; width: number; hasNote?: boolean; busy?: boolean;
  onOpen: () => void; onPlay: () => void; onMore: () => void;
}) {
  const online = useOffline(s => s.online);
  const ids = useOffline(s => s.playlistIds[playlist.id]);
  const states = useOffline(s => s.items);
  const playingHere = usePlayer(s => s.playlistId === playlist.id && s.index >= 0);
  const local = ids ? ids.filter(id => states[id]?.state === "done").length : 0;
  const count = playlist.trackCount ?? ids?.length ?? null;
  const dimmed = !online && local === 0;
  return (
    <Pressable onPress={onOpen} onLongPress={onMore} delayLongPress={300} accessibilityRole="button"
      accessibilityLabel={`Плейлист «${playlist.title}»`}
      style={({ pressed }) => [{ width, gap: 6 }, pressed && { opacity: 0.85 }]}>
      <View style={{ opacity: dimmed ? 0.45 : 1 }}>
        <PlaylistCover id={playlist.id} title={playlist.title} uri={playlist.coverUrls?.[0]} size={width} rounded={radius.lg} />
        <View style={styles.badge}><KindBadge playlist={playlist} /></View>
        <Pressable onPress={onPlay} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Воспроизвести плейлист «${playlist.title}»`}
          style={({ pressed }) => [styles.play, playingHere && { backgroundColor: colors.accent2 }, pressed && { transform: [{ scale: 0.94 }] }]}>
          {busy ? <ActivityIndicator size="small" color={colors.accentInk} /> : <Play size={20} color={colors.accentInk} fill={colors.accentInk} />}
        </Pressable>
      </View>
      <View style={styles.footer}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{playlist.title}</Text>
            {hasNote ? <NotebookPen size={13} color={colors.text3} accessibilityLabel="Есть заметка" /> : null}
          </View>
          <Text variant="small" numberOfLines={1}>
            {count === null ? "—" : `${count} ${mediaWord(count)}`}
            {!online && ids ? ` · на телефоне ${local}` : ""}
          </Text>
        </View>
        <IconButton icon={MoreVertical} label={`Действия с плейлистом «${playlist.title}»`} size={18} onPress={onMore} />
      </View>
      {playlist.description ? <Text variant="small" numberOfLines={2} style={{ color: colors.text3 }}>{playlist.description}</Text> : null}
    </Pressable>
  );
});

/** Saved shared playlist (site SavedSharedPlaylistCard); opens the sharing screen. */
export function SavedSharedCard({ playlist, width, onOpen }: { playlist: SavedSharedPlaylistDto; width: number; onOpen: () => void }) {
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Сохранённый плейлист «${playlist.title}»`}
      style={({ pressed }) => [{ width, gap: 6 }, pressed && { opacity: 0.85 }]}>
      <View>
        <Cover seed={playlist.title} size={width} rounded={radius.lg} />
        <View style={styles.badge}>
          <View style={styles.sharedBadge}><Link2 size={11} color={colors.text} /><Text style={styles.sharedText}>ОБЩИЙ</Text></View>
        </View>
      </View>
      <Text variant="bodyStrong" numberOfLines={1}>{playlist.title}</Text>
      <Text variant="small" numberOfLines={1}>Поделился {playlist.sharedBy}</Text>
      <Text variant="small" numberOfLines={2} style={{ color: playlist.status !== "active" ? colors.danger : colors.text3 }}>
        {playlist.status !== "active" ? "Доступ закрыт" : playlist.trackCount === null
          ? "Обновляется автоматически" : sharedCount(playlist.trackCount, playlist.totalCount)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { position: "absolute", top: space.sm, left: space.sm },
  play: { position: "absolute", right: space.sm, bottom: space.sm, width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.accent, alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  footer: { flexDirection: "row", alignItems: "center", gap: 2 },
  sharedBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, height: 20, borderRadius: radius.pill,
    backgroundColor: alpha("#0b0a0f", 0.62) },
  sharedText: { fontSize: 10, letterSpacing: 0.5, color: colors.text, fontWeight: "600" },
});
