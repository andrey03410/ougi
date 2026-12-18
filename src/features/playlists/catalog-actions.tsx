import { router } from "expo-router";
import { ListMusic, Pencil, Play, Share2, Shuffle } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import type { PlaylistSummaryDto } from "@/lib/hibiki/contracts";
import { useCanEdit, useOffline } from "@/lib/offline";
import { DownloadButton } from "@/features/downloads/download-button";
import { ShareSheet } from "@/features/sharing/share-sheet";
import { Button, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { space } from "@/ui/theme";

export const OFFLINE_HINT = "Нет сети — изменения недоступны";

/** iOS cannot present a modal while another one is closing: open the next sheet after the slide. */
export function afterSheet(run: () => void) {
  setTimeout(run, 350);
}

/** Long-press / ⋯ menu of a catalog card: the site's card controls (play, edit, share) plus shuffle and download. */
export function CatalogActions({ playlist, onClose, onPlay }: {
  playlist: PlaylistSummaryDto | null; onClose: () => void; onPlay: (p: PlaylistSummaryDto, shuffle: boolean) => void;
}) {
  const canEdit = useCanEdit();
  const ids = useOffline(s => (playlist ? s.playlistIds[playlist.id] : undefined));
  const [share, setShare] = useState<PlaylistSummaryDto | null>(null);
  const p = playlist;
  return (
    <>
      <Sheet visible={!!p} onClose={onClose} title={p?.title}>
        {p ? (
          <View style={{ gap: space.sm }}>
            <Button kind="primary" icon={Play} label="Играть" onPress={() => { onClose(); onPlay(p, false); }} />
            <Button icon={Shuffle} label="Перемешать" onPress={() => { onClose(); onPlay(p, true); }} />
            <Button icon={ListMusic} label="Открыть плейлист" onPress={() => { onClose(); router.push({ pathname: "/playlist/[id]", params: { id: p.id } }); }} />
            <Button icon={Pencil} label="Редактировать плейлист" disabled={!canEdit}
              onPress={() => { onClose(); router.push({ pathname: "/playlist/edit", params: { id: p.id } }); }} />
            <Button icon={Share2} label="Поделиться" disabled={!canEdit} onPress={() => { onClose(); afterSheet(() => setShare(p)); }} />
            {ids ? (
              <View style={{ alignItems: "flex-start" }}>
                <DownloadButton kind="playlist" target={p.id} title={p.title} ids={ids} />
              </View>
            ) : null}
            {!canEdit ? <Text variant="small">{OFFLINE_HINT}</Text> : null}
          </View>
        ) : null}
      </Sheet>
      <ShareSheet visible={!!share} onClose={() => setShare(null)} playlistId={share?.id} title={share?.title} />
    </>
  );
}
