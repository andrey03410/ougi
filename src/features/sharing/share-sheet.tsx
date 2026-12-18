import { Download } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import type { ShareKind, ShareLinkDto } from "@/lib/hibiki/contracts";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Skeleton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { space } from "@/ui/theme";
import { Hint } from "@/features/settings/ui";
import { ShareExport } from "@/features/settings/transfer-export";
import { ShareLinkFields } from "./link-fields";
import { issueShare, sharingKeys, updateShareLink, type LinkUpdate } from "./model";

/**
 * «Поделиться» (the site's IssueShare): one record or a playlist gets a link at once; the link is copied
 * or sent through the system share sheet. Several records become a file for friends (ShareExportModal).
 */
export function ShareSheet({ visible, onClose, itemIds, playlistId, title }: {
  visible: boolean; onClose: () => void; itemIds?: string[]; playlistId?: string; title?: string;
}) {
  const several = !playlistId && (itemIds?.length ?? 0) > 1;
  const target: { kind: ShareKind; id: string } | undefined = playlistId ? { kind: "playlist", id: playlistId }
    : itemIds?.length === 1 ? { kind: "item", id: itemIds[0]! } : undefined;
  const [exporting, setExporting] = useState(false);
  useEffect(() => { if (!visible) setExporting(false); }, [visible]);

  if (several || exporting) {
    const selection = playlistId ? { playlistId } : { itemIds: itemIds ?? [] };
    return (
      <Sheet visible={visible} onClose={onClose} title="Скачать для друзей">
        <Text variant="small">Аудио, видео и карточки выбранных записей одним ZIP-файлом. Ссылка на скачивание появится в заданиях.</Text>
        <ShareExport selection={selection} defaultTitle={title ?? (playlistId ? "" : "Выбранные записи")} onDone={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Поделиться"
      footer={target?.kind === "playlist" ? (
        <Button label="Скачать файлом" icon={Download} style={{ flex: 1 }} onPress={() => setExporting(true)} />
      ) : undefined}>
      {visible && target ? <IssuedLink key={`${target.kind}:${target.id}`} kind={target.kind} targetId={target.id} /> : null}
      {!target ? <Hint>Выберите запись или плейлист.</Hint> : null}
    </Sheet>
  );
}

function IssuedLink({ kind, targetId }: { kind: ShareKind; targetId: string }) {
  const canEdit = useCanEdit();
  const [link, setLink] = useState<ShareLinkDto>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!canEdit) return;
    let active = true;
    setError("");
    issueShare(kind, targetId).then(
      result => {
        if (!active) return;
        setLink(result);
        void queryClient.invalidateQueries({ queryKey: sharingKeys.links });
      },
      (failure: Error) => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [kind, targetId, attempt, canEdit]);

  // A playlist link counts its records in the background: poll until the count arrives.
  const id = link?.id;
  const pendingCount = link?.kind === "playlist" && link.trackCount === null;
  useEffect(() => {
    if (!id || !pendingCount) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      const next = await api<ShareLinkDto>(`/share-links/${encodeURIComponent(id)}`).catch(() => undefined);
      if (!active) return;
      if (next?.trackCount != null) {
        setLink(current => current && { ...current, trackCount: next.trackCount, totalCount: next.totalCount,
          missingPermissionCount: next.missingPermissionCount, unavailableCount: next.unavailableCount });
        return;
      }
      timer = setTimeout(read, 3000);
    };
    void read();
    return () => { active = false; clearTimeout(timer); };
  }, [id, pendingCount]);

  async function patch(settings: LinkUpdate) {
    setLink(await updateShareLink(id!, settings));
    void queryClient.invalidateQueries({ queryKey: sharingKeys.links });
  }

  if (!canEdit && !link) return <Hint tone="warn">Нет сети — ссылку можно создать, когда появится подключение.</Hint>;
  if (error) return (
    <View style={{ gap: space.sm }}>
      <Hint tone="err">{error}</Hint>
      <Button label="Повторить" onPress={() => setAttempt(value => value + 1)} />
    </View>
  );
  if (!link) return (
    <View style={{ gap: space.sm }} accessibilityLabel="Создаём ссылку…">
      <Hint>Создаём ссылку…</Hint>
      <Skeleton height={56} />
      <Skeleton height={44} />
    </View>
  );
  return <ShareLinkFields link={link} patch={patch} />;
}
