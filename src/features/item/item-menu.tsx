import { router } from "expo-router";
import { ListEnd, ListMusic, ListPlus, Share2, Trash2, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { api } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { enqueue, entryFromItem, playNext } from "@/lib/player";
import { AddToPlaylistSheet } from "@/features/playlists/add-to-playlist";
import { ShareSheet } from "@/features/sharing/share-sheet";
import { Row } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors } from "@/ui/theme";
import { runGuarded } from "./external-use";
import { acknowledgedPath, externalUseWarning, itemExternalUses } from "./item-model";
import { invalidateLibrary } from "./queries";

/** iOS presents a new modal or alert only after the closing sheet has gone. */
const afterClose = () => new Promise(resolve => setTimeout(resolve, 350));

/** «Ещё» of the record screen: queue, playlist, share link and deletion from the library. */
export function ItemMenu({ item, visible, onClose, readOnly }: { item: ItemDto; visible: boolean; onClose: () => void; readOnly: boolean }) {
  const [playlist, setPlaylist] = useState(false);
  const [share, setShare] = useState(false);

  async function remove() {
    onClose();
    await afterClose();
    const known = itemExternalUses(item);
    const message = `«${item.title}» будет удалена из вашей медиатеки и ручных списков.` +
      (known.length ? "\n\n" + externalUseWarning(known, "Удаление") : "");
    if (!(await confirm("Удалить запись?", message, known.length ? "Удалить всё равно" : "Удалить"))) return;
    try {
      const path = `/items/${encodeURIComponent(item.id)}`;
      const done = await runGuarded(acknowledged => api(acknowledgedPath(path, acknowledged || known.length > 0), "DELETE").then(() => true),
        [], "Запись используется в других сервисах", "Удалить всё равно", "Удаление");
      if (!done) return;
      toast("Запись удалена");
      invalidateLibrary();
      if (router.canGoBack()) router.back(); else router.replace("/");
    } catch (e) {
      toastError(e);
    }
  }

  const action = (icon: LucideIcon, title: string, run: () => void, options: { disabled?: boolean; danger?: boolean; subtitle?: string } = {}) => {
    const Icon = icon;
    return (
      <Row key={title} title={title} subtitle={options.subtitle} dimmed={options.disabled}
        left={<Icon size={20} color={options.danger ? colors.danger : colors.text2} />}
        onPress={options.disabled ? undefined : run} style={{ paddingHorizontal: 0, minHeight: 52 }} />
    );
  };
  const offlineHint = readOnly ? "Нет сети — изменения недоступны" : undefined;
  return (
    <>
      <Sheet visible={visible} onClose={onClose} title={item.title}>
        {action(ListPlus, "Играть далее", () => { playNext(entryFromItem(item)); toast("Запись сыграет следующей"); onClose(); })}
        {action(ListEnd, "В очередь", () => { enqueue([entryFromItem(item)]); toast("Добавлено в очередь"); onClose(); })}
        {action(ListMusic, "В плейлист", () => { onClose(); void afterClose().then(() => setPlaylist(true)); }, { disabled: readOnly, subtitle: offlineHint })}
        {action(Share2, "Поделиться", () => { onClose(); void afterClose().then(() => setShare(true)); }, { disabled: readOnly, subtitle: offlineHint })}
        {action(Trash2, "Удалить из медиатеки", () => void remove(), { disabled: readOnly, danger: true, subtitle: offlineHint })}
      </Sheet>
      <AddToPlaylistSheet visible={playlist} onClose={() => setPlaylist(false)} itemIds={[item.id]} />
      <ShareSheet visible={share} onClose={() => setShare(false)} itemIds={[item.id]} title={item.title} />
    </>
  );
}
