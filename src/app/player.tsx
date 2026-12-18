import { router } from "expo-router";
import { ChevronDown, Info, ListOrdered, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DownloadButton } from "@/features/downloads/download-button";
import { PlayerVisual } from "@/features/player/visual";
import { QueueSheet } from "@/features/player/queue-sheet";
import { SeekBar } from "@/features/player/seek-bar";
import { cycleRepeat, next, previous, seek, toggle, toggleShuffle, useCurrent, usePlayer } from "@/lib/player";
import { useOffline } from "@/lib/offline";
import { Empty, IconButton, Pill, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";

const originLabel = { local: "С телефона", cache: "Из кэша", network: "По сети" } as const;

export default function PlayerScreen() {
  const entry = useCurrent();
  const { width } = useWindowDimensions();
  const playing = usePlayer(s => s.playing);
  const buffering = usePlayer(s => s.buffering);
  const position = usePlayer(s => s.position);
  const duration = usePlayer(s => s.duration);
  const repeat = usePlayer(s => s.repeat);
  const shuffle = usePlayer(s => s.shuffle);
  const origin = usePlayer(s => s.origin);
  const error = usePlayer(s => s.error);
  const index = usePlayer(s => s.index);
  const count = usePlayer(s => s.entries.length);
  // Records without their own file (YouTube only) cannot be downloaded (В3).
  const snapshotHas = useOffline(s => !!entry && !!s.snapshot[entry.id]?.playable);
  const [queue, setQueue] = useState(false);
  const size = Math.min(width - space.xl * 2, 420);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  // The record opens as an ordinary screen under the closed player, with its own back button.
  const openItem = (id: string) => {
    close();
    setTimeout(() => router.push({ pathname: "/item/[id]", params: { id } }), 350);
  };
  if (!entry) return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}><Empty title="Очередь пуста" text="Выберите запись в медиатеке" /></SafeAreaView>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top", "bottom"]}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space.sm }}>
        <IconButton icon={ChevronDown} label="Свернуть плеер" onPress={close} />
        <Text variant="caption" style={{ flex: 1, textAlign: "center" }}>{index + 1} из {count}</Text>
        <IconButton icon={ListOrdered} label="Очередь" onPress={() => setQueue(true)} />
      </View>
      <ScrollView contentContainerStyle={{ alignItems: "center", paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.lg }}>
        <View style={{ minHeight: size, justifyContent: "center", marginTop: space.md }}>
          <PlayerVisual entry={entry} size={size} />
        </View>
        <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: space.md }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="title" numberOfLines={2}>{entry.title}</Text>
            <Text variant="body" numberOfLines={1} style={{ color: colors.text2 }}>{entry.subtitle || "Hibiki"}</Text>
          </View>
          {snapshotHas ? <DownloadButton kind="item" target={entry.id} title={entry.title} ids={[entry.id]} variant="icon" /> : null}
          <IconButton icon={Info} label="Карточка записи" onPress={() => openItem(entry.id)} />
        </View>
        <View style={{ alignSelf: "stretch" }}>
          <SeekBar position={position} duration={duration || entry.duration || 0} onSeek={s => void seek(s)} />
        </View>
        {error ? <Text variant="small" style={{ color: colors.danger }}>{error}</Text> : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", alignSelf: "stretch" }}>
          <IconButton icon={Shuffle} label={shuffle ? "Выключить перемешивание" : "Перемешать"} active={shuffle}
            color={shuffle ? colors.accent : colors.text2} onPress={toggleShuffle} />
          <IconButton icon={SkipBack} size={30} label="Предыдущая" onPress={previous} />
          <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={playing ? "Пауза" : "Играть"}
            style={({ pressed }) => ({ width: 76, height: 76, borderRadius: 38, backgroundColor: colors.accent, alignItems: "center",
              justifyContent: "center", transform: [{ scale: pressed ? 0.95 : 1 }] })}>
            {buffering && playing ? <ActivityIndicator color={colors.bg} /> :
              playing ? <Pause size={34} color={colors.bg} fill={colors.bg} /> : <Play size={34} color={colors.bg} fill={colors.bg} style={{ marginLeft: 4 }} />}
          </Pressable>
          <IconButton icon={SkipForward} size={30} label="Следующая" onPress={next} />
          <IconButton icon={repeat === "one" ? Repeat1 : Repeat} label={repeat === "off" ? "Повтор выключен" : repeat === "all" ? "Повтор очереди" : "Повтор записи"}
            active={repeat !== "off"} color={repeat !== "off" ? colors.accent : colors.text2} onPress={cycleRepeat} />
        </View>
        {origin ? <Pill label={originLabel[origin]} tone={origin === "network" ? "neutral" : "ok"} /> : null}
      </ScrollView>
      <QueueSheet visible={queue} onClose={() => setQueue(false)} />
    </SafeAreaView>
  );
}
