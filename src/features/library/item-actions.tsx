import { router } from "expo-router";
import {
  Copy, Download, ExternalLink, FileText, Heart, ListEnd, ListMinus, ListPlus, ListStart, type LucideIcon, RefreshCw, Share2,
  SquareCheck, Tags, Trash2, Video,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOffline } from "@/lib/offline";
import { enqueue, entryFromItem, playNext } from "@/lib/player";
import { DownloadButton } from "@/features/downloads/download-button";
import { AddToPlaylistSheet } from "@/features/playlists/add-to-playlist";
import { TagPickerSheet } from "@/features/item/tag-picker";
import { ShareSheet } from "@/features/sharing/share-sheet";
import { rowFromItem } from "@/features/common/rows";
import { Cover, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { toast, toastError } from "@/ui/toast";
import { colors, space, touch } from "@/ui/theme";
import { changeTags, createSharedCopy, deleteItems, offlineHint, setFavorite, startJob } from "./actions";

type Sub = "playlist" | "tags" | "share" | "closing" | null;

/** The long-press menu of one record (the site's row «⋯» menu, ported to a bottom sheet). */
export function ItemActionsSheet({ visible, onClose, item, context }: {
  visible: boolean;
  onClose: () => void;
  item: ItemDto | null;
  context?: { playlistId?: string; onRemoveFromPlaylist?: () => void; onSelect?: () => void };
}) {
  const canEdit = useCanEdit();
  const inSnapshot = useOffline(s => (item ? !!s.snapshot[item.id] : false));
  const [sub, setSub] = useState<Sub>(null);
  const [favorite, setFav] = useState(!!item?.favorite);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { setFav(!!item?.favorite); }, [item?.id, item?.favorite]);
  useEffect(() => { if (!visible) setSub(null); }, [visible]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!item) return <></>;
  const current = item;

  const own = current.sources.filter(source => !source.shared);
  const borrowedOnly = !!current.shared && !own.length;
  const youtube = own.some(source => source.provider === "youtube");
  const externalUrl = own.find(source => source.url)?.url;
  const canCopy = !!current.shared?.available && current.sources.some(source => source.shared && source.status !== "unavailable");
  const row = rowFromItem(current);

  // A second sheet opens after this one has gone: iOS cannot present a modal while another is dismissing.
  function open(next: "playlist" | "tags" | "share") {
    setSub("closing");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSub(next), Platform.OS === "ios" ? 380 : 60);
  }
  function closeAll() { setSub(null); onClose(); }
  function run(action: () => void) { action(); onClose(); }
  async function mutate(action: () => Promise<unknown>, done?: string, close = true) {
    if (!canEdit) { toast(offlineHint); return; }
    setBusy(true);
    try {
      await action();
      if (done) toast(done);
      if (close) onClose();
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }
  const edit = (label: string, icon: LucideIcon, action: () => void, options: { danger?: boolean } = {}) =>
    <Action key={label} label={label} icon={icon} danger={options.danger} disabled={!canEdit || busy}
      hint={!canEdit ? offlineHint : undefined} onPress={action} />;

  return (
    <>
      <Sheet visible={visible && sub === null} onClose={onClose}>
        <View style={styles.head}>
          <Cover uri={row.artwork} seed={current.title} size={52} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="heading" numberOfLines={2}>{current.title}</Text>
            <Text variant="small" numberOfLines={1}>{row.subtitle || (current.kind === "video" ? "Видео" : "Аудио")}</Text>
          </View>
        </View>
        <View>
          <Action label="Играть следующей" icon={ListStart} onPress={() => run(() => { playNext(entryFromItem(current)); toast("Запись будет играть следующей"); })} />
          <Action label="Добавить в очередь" icon={ListEnd} onPress={() => run(() => { enqueue([entryFromItem(current)]); toast("Добавлено в очередь"); })} />
          {context?.onSelect ? <Action label="Выбрать" icon={SquareCheck} onPress={() => run(context.onSelect!)} /> : null}
          <Action label="Открыть карточку" icon={FileText} onPress={() => run(() => router.push({ pathname: "/item/[id]", params: { id: current.id } }))} />
          {edit(favorite ? "Убрать из избранного" : "Добавить в избранное", Heart, () => void mutate(async () => {
            await setFavorite(current.id, !favorite);
            setFav(!favorite);
          }, favorite ? "Убрано из избранного" : "Добавлено в избранное", false))}
          {edit("Добавить в плейлист", ListPlus, () => open("playlist"))}
          {context?.onRemoveFromPlaylist ? edit("Убрать из плейлиста", ListMinus, () => run(context.onRemoveFromPlaylist!)) : null}
          {edit("Теги", Tags, () => open("tags"))}
          {!borrowedOnly ? edit("Поделиться", Share2, () => open("share")) : null}
          {inSnapshot ? (
            <View style={styles.action}>
              <Download size={20} color={colors.text2} />
              <Text variant="body" style={{ flex: 1 }}>На телефоне</Text>
              <DownloadButton kind="item" target={current.id} title={current.title} ids={[current.id]} />
            </View>
          ) : null}
          {canCopy ? edit("Создать локальную копию", Copy, () => void mutate(() => createSharedCopy(current.id), "Задание на создание локальной копии добавлено в очередь")) : null}
          {youtube ? <>
            {edit("Скачать аудио с YouTube на сервер", Download, () => void mutate(() => startJob("youtube-download", current.id, "audio"), "Задание добавлено в очередь"))}
            {edit("Скачать видео с YouTube на сервер", Video, () => void mutate(() => startJob("youtube-download", current.id, "video"), "Задание добавлено в очередь"))}
            {edit("Проверить источник", RefreshCw, () => void mutate(() => startJob("youtube-refresh", current.id), "Задание добавлено в очередь"))}
          </> : null}
          {externalUrl ? <Action label="Открыть источник" icon={ExternalLink} onPress={() => run(() => void Linking.openURL(externalUrl))} /> : null}
          {edit("Удалить из медиатеки", Trash2, () => void mutate(async () => {
            const deleted = await deleteItems([current]);
            if (deleted.length) toast("Запись удалена");
          }), { danger: true })}
        </View>
      </Sheet>
      <AddToPlaylistSheet visible={sub === "playlist"} onClose={closeAll} itemIds={[current.id]} />
      <TagPickerSheet visible={sub === "tags"} onClose={closeAll} title={current.title}
        selected={current.tags.filter(tag => !tag.archived).map(tag => tag.id)}
        onApply={async change => {
          try {
            await changeTags([current.id], change);
            toast("Теги сохранены");
          } catch (error) {
            toastError(error);
          }
        }} />
      <ShareSheet visible={sub === "share"} onClose={closeAll} itemIds={[current.id]} title={current.title} />
    </>
  );
}

function Action({ label, icon: Icon, onPress, danger, disabled, hint }: {
  label: string; icon: LucideIcon; onPress: () => void; danger?: boolean; disabled?: boolean; hint?: string;
}) {
  const color = danger ? colors.danger : colors.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={hint} accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.action, pressed && { backgroundColor: colors.s1 }, disabled && { opacity: 0.4 }]}>
      <Icon size={20} color={danger ? colors.danger : colors.text2} />
      <View style={{ flex: 1 }}>
        <Text variant="body" style={{ color }}>{label}</Text>
        {hint ? <Text variant="caption">{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.md, paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  action: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: touch + 4, paddingVertical: 6,
    borderRadius: 10, paddingHorizontal: 4 },
});
