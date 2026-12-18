import { useRef, useState } from "react";
import { type GestureResponderEvent, View } from "react-native";
import { formatDuration } from "@/lib/format";
import { Text } from "@/ui/primitives";
import { colors } from "@/ui/theme";

/** Touch seek bar: drag or tap; the position is applied on release. */
export function SeekBar({ position, duration, onSeek }: { position: number; duration: number; onSeek: (seconds: number) => void }) {
  const width = useRef(1);
  const [drag, setDrag] = useState<number | null>(null);
  const value = drag ?? position;
  const ratio = duration > 0 ? Math.min(1, Math.max(0, value / duration)) : 0;
  const at = (e: GestureResponderEvent) => Math.min(1, Math.max(0, e.nativeEvent.locationX / width.current)) * duration;
  return (
    <View>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel="Позиция"
        accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(value), text: formatDuration(value) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={e => onSeek(Math.max(0, Math.min(duration, position + (e.nativeEvent.actionName === "increment" ? 10 : -10))))}
        onLayout={e => { width.current = e.nativeEvent.layout.width || 1; }}
        onStartShouldSetResponder={() => duration > 0}
        onMoveShouldSetResponder={() => duration > 0}
        onResponderGrant={e => setDrag(at(e))}
        onResponderMove={e => setDrag(at(e))}
        onResponderRelease={e => { const v = at(e); setDrag(null); onSeek(v); }}
        onResponderTerminate={() => setDrag(null)}
        style={{ height: 32, justifyContent: "center" }}
      >
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: colors.s3 }}>
          <View style={{ width: `${ratio * 100}%`, height: 4, borderRadius: 2, backgroundColor: colors.accent }} />
        </View>
        <View pointerEvents="none" style={{ position: "absolute", left: `${ratio * 100}%`, marginLeft: -8, width: 16, height: 16,
          borderRadius: 8, backgroundColor: colors.text, transform: [{ scale: drag !== null ? 1.25 : 1 }] }} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text variant="caption">{formatDuration(value)}</Text>
        <Text variant="caption">{duration > 0 ? `−${formatDuration(Math.max(0, duration - value))}` : "—"}</Text>
      </View>
    </View>
  );
}
