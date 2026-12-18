// «Файлы» tab of the site's ImportModal: audio and video from the phone.
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { ArrowUpRight, FileAudio, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatBytes } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Card, IconButton, ProgressBar, Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { discardCopy, uploadMedia, type PickedFile } from "./upload";

export const MEDIA_TYPES = ["audio/*", "video/*", "application/ogg", "application/octet-stream"];

export function pickedFrom(result: DocumentPicker.DocumentPickerResult): PickedFile[] {
  if (result.canceled) return [];
  return result.assets.map(asset => ({ uri: asset.uri, name: asset.name, size: asset.size ?? 0, mimeType: asset.mimeType }));
}

export function FilesTab({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const canEdit = useCanEdit();
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [error, setError] = useState("");
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  useEffect(() => onBusy(busy), [busy, onBusy]);

  async function choose() {
    const picked = pickedFrom(await DocumentPicker.getDocumentAsync({ type: MEDIA_TYPES, multiple: true, copyToCacheDirectory: true }));
    if (!picked.length) return;
    setFiles(old => [...old, ...picked.filter(p => !old.some(o => o.uri === p.uri))]);
    setError("");
  }

  async function submit() {
    if (upload.current || !files.length) return;
    const controller = new AbortController();
    upload.current = controller;
    setBusy(true);
    setError("");
    setSent(0);
    setTotalBytes(files.reduce((sum, f) => sum + f.size, 0));
    let done = 0, base = 0;
    const remaining = [...files];
    try {
      while (remaining.length) {
        const file = remaining[0]!;
        await uploadMedia(file, controller.signal, bytes => setSent(base + bytes));
        base += file.size;
        done++;
        remaining.shift();
        discardCopy(file);
        setFiles([...remaining]);
      }
      toast(`Добавлено файлов: ${done}`);
      await queryClient.invalidateQueries({ queryKey: ["hibiki"] });
      router.back();
    } catch (e) {
      if (done) void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
      if (!controller.signal.aborted) setError((done ? `Добавлено файлов: ${done}. ` : "") + (e as Error).message);
      else if (done) toast(`Добавлено файлов: ${done}`);
    } finally {
      upload.current = null;
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.lg }}>
      <Card style={{ alignItems: "center" }}>
        <FileAudio size={30} color={colors.accent} />
        <Text variant="heading">{files.length ? `Выбрано файлов: ${files.length}` : "Выберите файлы на телефоне"}</Text>
        <Text variant="small" style={{ textAlign: "center" }}>Аудио и видео · MP3, FLAC, WAV, MP4, WebM и другие. Файлы загружаются без изменений.</Text>
        <Button label="Выбрать файлы" disabled={busy || !canEdit} onPress={() => void choose()} />
      </Card>
      {files.map((file, index) => (
        <View key={file.uri} style={styles.file}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1}>{file.name}</Text>
            <Text variant="small">{formatBytes(file.size)}</Text>
          </View>
          <IconButton icon={X} size={16} label={`Убрать ${file.name}`} disabled={busy}
            onPress={() => setFiles(files.filter((_, i) => i !== index))} />
        </View>
      ))}
      {busy ? <View style={{ gap: 6 }}>
        <ProgressBar value={totalBytes ? sent / totalBytes : 0} height={6} />
        <Text variant="small">Загружено {formatBytes(sent)} из {formatBytes(totalBytes)}</Text>
      </View> : null}
      {error ? <Text variant="small" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text> : null}
      <View style={styles.actions}>
        {busy ? <Button label="Отменить" style={{ flex: 1 }} onPress={() => upload.current?.abort()} /> : null}
        <Button label="Добавить файлы" icon={ArrowUpRight} kind="primary" style={{ flex: 1 }} busy={busy}
          disabled={!files.length || !canEdit} onPress={() => void submit()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  file: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  actions: { flexDirection: "row", gap: space.sm },
});
