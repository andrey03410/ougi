import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import YoutubeIframe, { PLAYER_STATES, type YoutubeIframeRef } from "react-native-youtube-iframe";
import { authHeaders } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";
import { localCopy, useOffline } from "@/lib/offline";
import { type PlayEntry, usePlayer, youtubeEnded, youtubeProgress } from "@/lib/player";
import { Cover, Text } from "@/ui/primitives";
import { colors, radius } from "@/ui/theme";

/**
 * Picture of the current record: the video, muted and kept in step with the
 * sound engine; a YouTube player for YouTube-only records; else the cover.
 */
export function PlayerVisual({ entry, size }: { entry: PlayEntry; size: number }) {
  const youtube = usePlayer(s => s.youtube);
  const online = useOffline(s => s.online);
  const local = localCopy(entry.id);
  if (youtube && entry.youtubeId) {
    if (!online) return <Placeholder entry={entry} size={size} text="YouTube недоступен без сети" />;
    return <YoutubeVisual entry={entry} width={size} />;
  }
  const uri = local?.video ?? (online && entry.videoUrl ? absoluteUrl(entry.videoUrl) : undefined);
  if (!uri) return <Cover uri={local?.artwork ?? entry.artwork} seed={entry.title} size={size} rounded={radius.lg} />;
  return <SyncedVideo uri={uri} remote={!uri.startsWith("file:")} width={size} key={uri} />;
}

function Placeholder({ entry, size, text }: { entry: PlayEntry; size: number; text: string }) {
  return (
    <View style={{ alignItems: "center", gap: 8 }}>
      <Cover uri={localCopy(entry.id)?.artwork ?? entry.artwork} seed={entry.title} size={size} rounded={radius.lg} dimmed />
      <Text variant="small">{text}</Text>
    </View>
  );
}

function SyncedVideo({ uri, remote, width }: { uri: string; remote: boolean; width: number }) {
  const player = useVideoPlayer(remote ? { uri, headers: authHeaders() } : { uri }, p => { p.muted = true; p.loop = false; });
  const playing = usePlayer(s => s.playing);
  const position = usePlayer(s => s.position);
  useEffect(() => { if (playing) player.play(); else player.pause(); }, [playing, player]);
  useEffect(() => {
    if (Math.abs(player.currentTime - position) > 0.7) player.currentTime = position;
  }, [position, player]);
  return (
    <View style={{ width, aspectRatio: 16 / 9, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#000" }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />
    </View>
  );
}

function YoutubeVisual({ entry, width }: { entry: PlayEntry; width: number }) {
  const ref = useRef<YoutubeIframeRef | null>(null);
  const playing = usePlayer(s => s.playing);
  const position = usePlayer(s => s.position);
  const lastSeek = useRef(0);
  useEffect(() => {
    const timer = setInterval(async () => {
      const r = ref.current;
      if (!r) return;
      try {
        const [time, duration] = await Promise.all([r.getCurrentTime(), r.getDuration()]);
        lastSeek.current = time;
        youtubeProgress(time, duration, usePlayer.getState().playing);
      } catch { /* not ready */ }
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (Math.abs(position - lastSeek.current) > 2) { ref.current?.seekTo(position, true); lastSeek.current = position; }
  }, [position]);
  return (
    <View style={{ width, height: (width * 9) / 16, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.ink }}>
      <YoutubeIframe ref={ref} width={width} height={(width * 9) / 16} videoId={entry.youtubeId!} play={playing}
        forceAndroidAutoplay initialPlayerParams={{ controls: false, rel: false, preventFullScreen: true }}
        onChangeState={(state: PLAYER_STATES) => {
          if (state === PLAYER_STATES.ENDED) youtubeEnded();
          else if (state === PLAYER_STATES.PLAYING) usePlayer.setState({ playing: true });
          else if (state === PLAYER_STATES.PAUSED) usePlayer.setState({ playing: false });
        }} />
    </View>
  );
}
