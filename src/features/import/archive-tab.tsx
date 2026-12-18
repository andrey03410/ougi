// «Архив Hibiki» tab of the site's ImportModal: upload a ZIP exported from Hibiki for a checked import.
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { ArrowUpRight, FileArchive, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { formatBytes } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Card, IconButton, ProgressBar, Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { pickedFrom } from "./files-tab";
import { discardCopy, uploadArchive, type PickedFile } from "./upload";

const ZIP_TYPES = ["application/zip", "application/x-zip-compressed", "application/octet-stream"];

export function ArchiveTab({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const canEdit = useCanEdit();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState("");
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  useEffect(() => onBusy(busy), [busy, onBusy]);

  async function choose() {
    const [picked] = pickedFrom(await DocumentPicker.getDocumentAsync({ type: ZIP_TYPES, copyToCacheDirectory: true }));
    if (!picked) return;
    if (!picked.name.toLowerCase().endsWith(".zip")) {
      setError("Выберите архив .zip библиотеки Hibiki");
      return;
    }
    setFile(picked);
    setSent(0);
    setError("");
  }

  async function submit() {
    if (!file || upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    setBusy(true);
    setError("");
    try {
      await uploadArchive(file, controller.signal, setSent);
      discardCopy(file);
      toast("Файл получен. Посмотрите отчёт перед применением.");
      void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
      router.replace("/jobs");
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      upload.current = null;
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.lg }}>
      <Card style={{ alignItems: "center" }}>
        <FileArchive size={30} color={colors.accent} />
        <Text variant="heading">{file ? "Выбран архив" : "Выберите архив на телефоне"}</Text>
        <Text variant="small" style={{ textAlign: "center" }}>ZIP-архив, экспортированный из Hibiki</Text>
        <Button label="Выбрать архив" disabled={busy || !canEdit} onPress={() => void choose()} />
      </Card>
      {file ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1}>{file.name}</Text>
            <Text variant="small">{formatBytes(file.size)}</Text>
          </View>
          <IconButton icon={X} size={16} label={`Убрать ${file.name}`} disabled={busy} onPress={() => setFile(null)} />
        </View>
      ) : null}
      {busy && file ? <View style={{ gap: 6 }}>
        <ProgressBar value={file.size ? sent / file.size : 0} height={6} />
        <Text variant="small">{formatBytes(sent)} из {formatBytes(file.size)} · Загружаем и проверяем</Text>
      </View> : <Text variant="small">Hibiki покажет состав файла до применения.</Text>}
      {error ? <Text variant="small" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text> : null}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        {busy ? <Button label="Отменить" style={{ flex: 1 }} onPress={() => upload.current?.abort()} /> : null}
        <Button label={busy ? "Загрузка…" : "Проверить архив"} icon={ArrowUpRight} kind="primary" style={{ flex: 1 }}
          busy={busy} disabled={!file || !canEdit} onPress={() => void submit()} />
      </View>
    </View>
  );
}
