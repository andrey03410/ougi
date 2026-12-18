import { ChevronRight, ListRestart, MoreHorizontal, NotebookPen, Pencil, Play, Share2, Shuffle, Sparkles } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { humanDuration, mediaWord } from "@/lib/format";
import { DownloadButton } from "@/features/downloads/download-button";
import { Button, IconButton, Text } from "@/ui/primitives";
import { alpha, colors, radius, space } from "@/ui/theme";
import { KindBadge, PlaylistCover } from "./cover";

export type HeaderModel = {
  id: string;
  title: string;
  description?: string;
  cover?: string | null;
  manual: boolean;
  youtubeLinked?: boolean;
  /** Rule summary for automatic playlists. */
  rules?: string;
  total: number | null;
  duration: number | null;
  ids: string[];
  note?: string;
};

/** Hero of the playlist page (site playlist-detail-hero): cover, type, title, count and duration, actions. */
export function DetailHeader({ model, canEdit, online, busy, playingHere, shuffled, onPlay, onShuffle, onEdit, onShare, onMore, onNote, onRules }: {
  model: HeaderModel; canEdit: boolean; online: boolean; busy: "play" | "shuffle" | null; playingHere: boolean; shuffled: boolean;
  onPlay: () => void; onShuffle: () => void; onEdit: () => void; onShare: () => void; onMore: () => void; onNote: () => void; onRules: () => void;
}) {
  const empty = !model.total;
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <PlaylistCover id={model.id} title={model.title} uri={model.cover} size={132} rounded={radius.lg} />
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <KindBadge playlist={model} detail />
          <Text variant="title" numberOfLines={3}>{model.title}</Text>
          <Text variant="small">
            {model.total === null ? "…" : `${model.total} ${mediaWord(model.total)}`}
            {model.duration ? ` · ${humanDuration(model.duration)}` : ""}
          </Text>
        </View>
      </View>
      {model.description ? <Text variant="small" style={{ color: colors.text2 }}>{model.description}</Text> : null}
      <View style={styles.actions}>
        <Button kind="primary" icon={Play} label="Играть" style={{ flex: 1 }} busy={busy === "play"} disabled={empty} onPress={onPlay} />
        <Button icon={playingHere && shuffled ? ListRestart : Shuffle} label={playingHere && shuffled ? "Исходный порядок" : "Перемешать"}
          style={{ flex: 1 }} busy={busy === "shuffle"} disabled={empty || (model.total ?? 0) < 2} onPress={onShuffle} />
      </View>
      <View style={styles.tools}>
        <DownloadButton kind="playlist" target={model.id} title={model.title} ids={model.ids} />
        <View style={{ flex: 1 }} />
        <IconButton icon={Share2} label="Поделиться" disabled={!canEdit} onPress={onShare} />
        <IconButton icon={Pencil} label={model.youtubeLinked ? "Название и описание" : model.manual ? "Изменить плейлист" : "Изменить правила"}
          disabled={!canEdit} onPress={onEdit} />
        {online ? <IconButton icon={NotebookPen} label="Заметка" active={!!model.note} onPress={onNote} /> : null}
        <IconButton icon={MoreHorizontal} label="Действия с плейлистом" onPress={onMore} />
      </View>
      {model.note ? (
        <Pressable onPress={onNote} style={styles.note} accessibilityRole="button" accessibilityLabel="Заметка">
          <NotebookPen size={15} color={colors.text3} />
          <Text variant="small" numberOfLines={3} style={{ flex: 1 }}>{model.note}</Text>
        </Pressable>
      ) : null}
      {model.rules ? (
        <Pressable onPress={onRules} disabled={!canEdit} style={styles.rules} accessibilityRole="button">
          <Sparkles size={18} color={colors.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">Подборка обновляется сама</Text>
            <Text variant="small">{model.rules}. Аудио и видео могут звучать в одной очереди.</Text>
          </View>
          <Text variant="small" style={{ color: colors.accent }}>Правила</Text>
          <ChevronRight size={15} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md },
  top: { flexDirection: "row", gap: space.lg, alignItems: "center" },
  actions: { flexDirection: "row", gap: space.sm },
  tools: { flexDirection: "row", alignItems: "center", gap: 2 },
  note: { flexDirection: "row", gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.s1 },
  rules: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, borderRadius: radius.md,
    backgroundColor: alpha(colors.accent, 0.08) },
});
