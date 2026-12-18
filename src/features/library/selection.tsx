import {
  CheckSquare, Download, Ellipsis, Heart, HeartOff, ListEnd, ListPlus, Mic, Play, Share2, Tags, Trash2, X,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { estimate, freeSpace, subscribe, useCanEdit, useOffline } from "@/lib/offline";
import { enqueue, playEntries } from "@/lib/player";
import { formatBytes, mediaWord } from "@/lib/format";
import { AddToPlaylistSheet } from "@/features/playlists/add-to-playlist";
import { TagPickerSheet } from "@/features/item/tag-picker";
import { ShareSheet } from "@/features/sharing/share-sheet";
import { Button, IconButton, Segmented, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { toast, toastError } from "@/ui/toast";
import { colors, fonts, space } from "@/ui/theme";
import { changeTags, deleteItems, entriesFor, offlineHint, setFavorites, setPerformance } from "./actions";
import type { Performance } from "./taxonomy";

type Sheet = "playlist" | "tags" | "share" | "download" | "more" | "performance" | null;

/** Top of the screen in selection mode: count, «select all», leave selection. */
export function SelectionTop({ count, onSelectAll, onClear, selectingAll }: {
  count: number; onSelectAll: () => void; onClear: () => void; selectingAll: boolean;
}) {
  return (
    <View style={styles.top}>
      <IconButton icon={X} label="Снять выбор" onPress={onClear} />
      <Text variant="title" style={{ flex: 1 }}>Выбрано: {count}</Text>
      <Button compact kind="ghost" icon={CheckSquare} label="Выбрать все" busy={selectingAll} onPress={onSelectAll} />
    </View>
  );
}

/**
 * Action bar of the selection (the site's selection toolbar with BulkTagger and
 * «Создать плейлист», plus play, queue, phone download, share and delete).
 */
export function SelectionBar({ ids, loaded, onDone }: { ids: string[]; loaded: ReadonlyMap<string, ItemDto>; onDone: () => void }) {
  const canEdit = useCanEdit();
  const snapshot = useOffline(s => s.snapshot);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);

  // Tags every selected record has, and tags only some of them have (the site's tri-state chips).
  const tagState = useMemo(() => {
    if (sheet !== "tags") return { selected: [] as string[], partial: [] as string[] };
    const counts = new Map<string, number>();
    for (const id of ids) {
      const tags = loaded.get(id)?.tags.filter(tag => !tag.archived) ?? snapshot[id]?.tags ?? [];
      for (const tag of new Set(tags.map(t => t.id))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const all = [...counts].filter(([, n]) => n === ids.length).map(([id]) => id);
    const some = [...counts].filter(([, n]) => n < ids.length).map(([id]) => id);
    return { selected: all, partial: some };
  }, [sheet, ids, loaded, snapshot]);

  function open(next: Exclude<Sheet, null>, from?: Sheet) {
    if (!from) { setSheet(next); return; }
    // One sheet after another: iOS cannot present a modal while the previous one is dismissing.
    setSheet(null);
    setTimeout(() => setSheet(next), Platform.OS === "ios" ? 380 : 60);
  }
  const close = () => setSheet(null);
  const edit = (next: Exclude<Sheet, null>, from?: Sheet) => (canEdit ? open(next, from) : toast(offlineHint));
  async function run(action: () => Promise<unknown>, done: string, clear = true) {
    if (!canEdit) { toast(offlineHint); return; }
    setBusy(true);
    try {
      await action();
      toast(done);
      close();
      if (clear) onDone();
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!canEdit) { toast(offlineHint); return; }
    setBusy(true);
    try {
      const deleted = await deleteItems(items);
      if (deleted.length) {
        toast(`Удалено: ${deleted.length} ${mediaWord(deleted.length)}`);
        close();
        onDone();
      }
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }
  const entries = () => entriesFor(ids, loaded);
  const items = ids.map(id => ({ id, title: loaded.get(id)?.title ?? snapshot[id]?.title ?? id, externalUses: loaded.get(id)?.externalUses }));

  return (
    <>
      <View style={[styles.bar, { paddingBottom: space.sm }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
          <BarButton icon={Play} label="Играть" onPress={() => { playEntries(entries(), 0); onDone(); }} />
          <BarButton icon={ListEnd} label="В очередь" onPress={() => { enqueue(entries()); toast("Добавлено в очередь"); onDone(); }} />
          <BarButton icon={ListPlus} label="В плейлист" disabled={!canEdit} onPress={() => edit("playlist")} />
          <BarButton icon={Tags} label="Теги" disabled={!canEdit} onPress={() => edit("tags")} />
          <BarButton icon={Download} label="Скачать" onPress={() => open("download")} />
          <BarButton icon={Share2} label="Поделиться" disabled={!canEdit} onPress={() => edit("share")} />
          <BarButton icon={Ellipsis} label="Ещё" onPress={() => open("more")} />
        </ScrollView>
        {!canEdit ? <Text variant="caption" style={{ textAlign: "center", paddingBottom: 2 }}>{offlineHint}</Text> : null}
      </View>
      <AddToPlaylistSheet visible={sheet === "playlist"} onClose={close} itemIds={ids} />
      <TagPickerSheet visible={sheet === "tags"} onClose={close} title={`Разметка · ${ids.length} ${mediaWord(ids.length)}`}
        selected={tagState.selected} partial={tagState.partial}
        onApply={change => run(() => changeTags(ids, change), `Разметка обновлена: ${ids.length} ${mediaWord(ids.length)}`, false)} />
      <ShareSheet visible={sheet === "share"} onClose={close} itemIds={ids} title={`${ids.length} ${mediaWord(ids.length)}`} />
      <BulkDownloadSheet visible={sheet === "download"} onClose={close} ids={ids} titles={items} onDone={onDone} />
      <Sheet visible={sheet === "more"} onClose={close} title={`Выбрано: ${ids.length}`}>
        <MoreAction icon={Heart} label="Добавить в избранное" disabled={!canEdit || busy}
          onPress={() => void run(() => setFavorites(ids, true), "Добавлено в избранное")} />
        <MoreAction icon={HeartOff} label="Убрать из избранного" disabled={!canEdit || busy}
          onPress={() => void run(() => setFavorites(ids, false), "Убрано из избранного")} />
        <MoreAction icon={Mic} label="Исполнение…" disabled={!canEdit} onPress={() => edit("performance", "more")} />
        <MoreAction icon={Trash2} label="Удалить из медиатеки" danger disabled={!canEdit || busy}
          onPress={() => void remove()} />
        {!canEdit ? <Text variant="small">{offlineHint}</Text> : null}
      </Sheet>
      <PerformanceSheet visible={sheet === "performance"} onClose={close} busy={busy}
        onApply={value => void run(() => setPerformance(ids, value), `Исполнение обновлено: ${ids.length} ${mediaWord(ids.length)}`, false)} />
    </>
  );
}

function BarButton({ icon: Icon, label, onPress, disabled }: { icon: typeof Play; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.barButton, disabled && { opacity: 0.4 }, pressed && { backgroundColor: colors.s2 }]}>
      <Icon size={20} color={colors.text} />
      <Text style={styles.barLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function MoreAction({ icon: Icon, label, onPress, disabled, danger }: {
  icon: typeof Play; label: string; onPress: () => void; disabled?: boolean; danger?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.more, disabled && { opacity: 0.4 }, pressed && { backgroundColor: colors.s1 }]}>
      <Icon size={20} color={danger ? colors.danger : colors.text2} />
      <Text variant="body" style={danger ? { color: colors.danger } : undefined}>{label}</Text>
    </Pressable>
  );
}

function PerformanceSheet({ visible, onClose, onApply, busy }: {
  visible: boolean; onClose: () => void; onApply: (value: Performance) => void; busy: boolean;
}) {
  const [value, setValue] = useState<Performance>("vocal");
  return (
    <Sheet visible={visible} onClose={onClose} title="Исполнение"
      footer={<>
        <Button label="Отмена" onPress={onClose} style={{ flex: 1 }} />
        <Button kind="primary" label="Применить" busy={busy} onPress={() => onApply(value)} style={{ flex: 1 }} />
      </>}>
      <Segmented value={value} onChange={setValue}
        options={[{ value: "unknown", label: "Не указано" }, { value: "ost", label: "Без вокала" }, { value: "vocal", label: "С вокалом" }]} />
      <Text variant="small">«С вокалом» сохраняет уже указанные голоса записей.</Text>
    </Sheet>
  );
}

/** Phone download of several records: one record subscription each (P02). */
function BulkDownloadSheet({ visible, onClose, ids, titles, onDone }: {
  visible: boolean; onClose: () => void; ids: string[]; titles: { id: string; title: string }[]; onDone: () => void;
}) {
  const videoDefault = useOffline(s => s.settings.videoDefault);
  const [video, setVideo] = useState(videoDefault);
  const [busy, setBusy] = useState(false);
  const est = visible ? estimate(ids, video) : null;
  const free = visible ? freeSpace() : 0;
  async function start() {
    setBusy(true);
    try {
      for (const entry of titles) {
        const item = useOffline.getState().snapshot[entry.id];
        if (item?.playable) await subscribe("item", entry.id, entry.title, video);
      }
      toast("Скачивание началось — прогресс в «Скачанном»");
      onClose();
      onDone();
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Скачать на телефон"
      footer={<>
        <Button label="Отмена" onPress={onClose} style={{ flex: 1 }} />
        <Button kind="primary" icon={Download} label="Скачать" busy={busy} disabled={!est?.items} onPress={start} style={{ flex: 1 }} />
      </>}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">С видео</Text>
          <Text variant="small">Видеозаписи и видеоряд песен. Без видео — только звук в исходном качестве.</Text>
        </View>
        <Switch value={video} onValueChange={setVideo} accessibilityLabel="Скачивать с видео"
          trackColor={{ true: colors.accent, false: colors.s3 }} thumbColor={colors.text} />
      </View>
      {est ? (
        <View style={{ gap: 4 }}>
          <Text variant="body">{est.items} {mediaWord(est.items)} · около {formatBytes(est.bytes)}</Text>
          {est.unavailable ? <Text variant="small">{est.unavailable} {mediaWord(est.unavailable)} без своего файла — не скачиваются.</Text> : null}
          <Text variant="small" style={{ color: est.bytes > free ? colors.danger : colors.text3 }}>
            Свободно на телефоне: {Number.isFinite(free) ? formatBytes(free) : "—"}{est.bytes > free ? " — места не хватит, скачивание остановится" : ""}
          </Text>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: 52 },
  bar: { backgroundColor: colors.bgRaised, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: space.xs },
  actions: { paddingHorizontal: space.sm, gap: 2 },
  barButton: { minWidth: 64, height: 56, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 12, paddingHorizontal: 6 },
  barLabel: { fontFamily: fonts.medium, fontSize: 11, color: colors.text2 },
  more: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48, paddingHorizontal: 4, borderRadius: 10 },
});
