import { router } from "expo-router";
import { ListMusic, Music, X } from "lucide-react-native";
import { memo, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { formatDuration } from "@/lib/format";
import { Button, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { alpha, colors, radius, space } from "@/ui/theme";
import { dateLabel, dayString, numbers, outcomeLabels, triggerLabels, type Attempt, type ListeningOutcome } from "./api";

export type PeriodPreset = "all" | "today" | "7" | "30" | "custom";
export type JournalFilters = {
  period: PeriodPreset; from: string; through: string; itemId: string; playlistId: string; outcome: ListeningOutcome | "";
};
export const emptyFilters: JournalFilters = { period: "all", from: "", through: "", itemId: "", playlistId: "", outcome: "" };

/** Calendar days of the chosen period, inclusive, ГГГГ-ММ-ДД. */
export function periodDays(filters: JournalFilters): { from: string; through: string } {
  if (filters.period === "custom") return { from: filters.from, through: filters.through };
  if (filters.period === "all") return { from: "", through: "" };
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - (filters.period === "today" ? 0 : Number(filters.period) - 1));
  return { from: dayString(start), through: dayString(today) };
}

export function FilterChip({ label, active, onPress, onClear }: { label: string; active?: boolean; onPress: () => void; onClear?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}
      style={({ pressed }) => [{
        height: 36, paddingHorizontal: 12, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6,
        backgroundColor: active ? alpha(colors.accent, 0.18) : colors.s2,
      }, pressed && { opacity: 0.75 }]}>
      <Text numberOfLines={1} style={{ maxWidth: 200, fontFamily: "Onest_500Medium", fontSize: 13, color: active ? colors.accent : colors.text2 }}>{label}</Text>
      {onClear ? (
        <Pressable hitSlop={10} onPress={onClear} accessibilityLabel={`Сбросить: ${label}`}>
          <X size={14} color={active ? colors.accent : colors.text3} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}
      style={{ marginHorizontal: -space.lg }}>
      <View style={{ width: space.lg - space.sm }} />
      {children}
      <View style={{ width: space.lg - space.sm }} />
    </ScrollView>
  );
}

const outcomeTone: Record<ListeningOutcome, string> = {
  active: colors.text3, completed: colors.ok, partial: colors.accent, skipped: colors.warn, error: colors.danger,
};

/** One attempt of the journal: start, record, playlist, launch, outcome, time, seeks. */
export const AttemptRow = memo(function AttemptRow({ attempt, onPress }: { attempt: Attempt; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [{ paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 72, gap: 2 }, pressed && { backgroundColor: colors.s1 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{attempt.itemTitle || "Удалённая запись"}</Text>
        <Text variant="small" style={{ color: outcomeTone[attempt.outcome] }}>{outcomeLabels[attempt.outcome]}</Text>
      </View>
      <Text variant="small" numberOfLines={1}>
        {dateLabel(attempt.startedAt)} · {triggerLabels[attempt.trigger]} · {formatDuration(attempt.listened)}
        {attempt.seeks ? ` · перемоток ${numbers.format(attempt.seeks)}` : ""}
      </Text>
      {attempt.playlistId ? (
        <Text variant="small" numberOfLines={1} style={{ color: colors.text3 }}>
          Плейлист: {attempt.playlistTitle || "Удалённый плейлист"}
        </Text>
      ) : null}
    </Pressable>
  );
});

/** Actions of a journal row (the site's links in the table cells). */
export function AttemptSheet({ attempt, onClose, onFilterItem, onFilterPlaylist }: {
  attempt: Attempt | undefined; onClose: () => void; onFilterItem: (attempt: Attempt) => void; onFilterPlaylist: (attempt: Attempt) => void;
}) {
  return (
    <Sheet visible={!!attempt} onClose={onClose} title={attempt?.itemTitle || "Удалённая запись"}>
      {attempt ? (
        <>
          <Text variant="small">{dateLabel(attempt.startedAt)} · {triggerLabels[attempt.trigger]} · {outcomeLabels[attempt.outcome]}</Text>
          <Button label="Только эта запись в журнале" icon={Music} onPress={() => { onFilterItem(attempt); onClose(); }} />
          {attempt.playlistId ? (
            <Button label={`Только плейлист «${attempt.playlistTitle || "Удалённый плейлист"}»`} icon={ListMusic}
              onPress={() => { onFilterPlaylist(attempt); onClose(); }} />
          ) : null}
          {attempt.itemTitle ? (
            <Button label="Открыть карточку записи" onPress={() => {
              onClose();
              router.push({ pathname: "/item/[id]", params: { id: attempt.itemId } });
            }} />
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}
