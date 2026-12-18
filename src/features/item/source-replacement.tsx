import * as DocumentPicker from "expo-document-picker";
import { FileAudio, Link } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { formatDuration } from "@/lib/format";
import { Button, Card, Field, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";
import { runGuarded } from "./external-use";
import { itemExternalUses } from "./item-model";
import { invalidateLibrary } from "./queries";

interface Proposal {
  id: string;
  kind: "youtube" | "local";
  url: string | null;
  reason: string | null;
  preview: { title: string; duration: number | null; warnings: string[] } | null;
}

type Picked = { uri: string; name: string; mimeType?: string; size?: number };

/** Port of SourceReplacement.tsx: preview a YouTube link or a file from the phone, then confirm. */
export function SourceReplacement({ item, localOnly, onChanged }: { item: ItemDto; localOnly: boolean; onChanged: () => void }) {
  const path = `/items/${encodeURIComponent(item.id)}/replacements`;
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<Picked>();
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const loading = proposals === null;

  const list = useCallback(() => api<{ proposals: Proposal[] }>(path).then(r => r.proposals), [path]);
  useEffect(() => {
    let current = true;
    list().then(rows => { if (current) setProposals(rows); }, (failure: Error) => {
      if (!current) return;
      setProposals([]);
      setError(failure.message);
    });
    return () => { current = false; };
  }, [list]);

  function remember(proposal: Proposal) {
    setProposals(rows => {
      const current = rows ?? [];
      return current.some(row => row.id === proposal.id) ? current.map(row => row.id === proposal.id ? proposal : row) : [proposal, ...current];
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
      await list().then(setProposals, () => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function previewLink() {
    const { proposal } = await api<{ proposal: Proposal }>(`${path}/preview`, "POST", { url: url.trim() });
    remember(proposal);
    setUrl("");
  }

  async function pickFile() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["audio/*", "video/*", "application/octet-stream"], copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setFile({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size });
  }

  async function previewFile(candidate: Picked) {
    const body = new FormData();
    // React Native sends a { uri, name, type } part as the file's bytes.
    body.append("file", { uri: candidate.uri, name: candidate.name, type: candidate.mimeType ?? "application/octet-stream" } as unknown as Blob);
    const { proposal } = await api<{ proposal: Proposal }>(`${path}/preview`, "POST", body);
    remember(proposal);
    setFile(undefined);
  }

  async function check(proposal: Proposal) {
    const { proposal: checked } = await api<{ proposal: Proposal }>(`${path}/${encodeURIComponent(proposal.id)}/preview`, "POST", {});
    remember(checked);
  }

  async function resolve(proposal: Proposal, action: "confirm" | "decline") {
    if (action === "confirm") {
      const done = await runGuarded(acknowledged => api(`${path}/${encodeURIComponent(proposal.id)}/confirm`, "POST",
        acknowledged ? { acknowledgeExternalUse: true } : {}), itemExternalUses(item),
      "Запись используется в других сервисах", "Заменить всё равно");
      if (done === undefined) return;
    } else await api(`${path}/${encodeURIComponent(proposal.id)}/decline`, "POST", {});
    setProposals(rows => rows?.filter(row => row.id !== proposal.id) ?? []);
    if (action === "confirm") {
      setNotice(localOnly ? "Ваш файл добавлен" : "Предпочтительный источник обновлён");
      invalidateLibrary();
      onChanged();
    } else {
      setNotice(proposal.reason ? "Предложение отклонено" : "Замена отменена");
    }
  }

  return (
    <Card style={{ gap: space.md }}>
      <Text variant="heading">{localOnly ? "Добавить свой файл" : "Заменить источник"}</Text>
      {!localOnly ? (
        <View style={{ gap: space.sm }}>
          <Field label="Ссылка на ролик YouTube" value={url} onChangeText={setUrl} editable={!busy} maxLength={4000}
            keyboardType="url" autoCapitalize="none" autoCorrect={false} returnKeyType="go"
            onSubmitEditing={() => { if (url.trim() && !busy && !loading) void run(previewLink); }} />
          <Button compact icon={Link} label="Проверить ссылку" disabled={busy || loading || !url.trim()}
            onPress={() => void run(previewLink)} style={{ alignSelf: "flex-start" }} />
        </View>
      ) : null}
      <View style={{ gap: space.sm }}>
        <Text variant="caption">ЛОКАЛЬНЫЙ ФАЙЛ</Text>
        <Text variant="small" numberOfLines={2}>{file ? file.name : "Аудио или видео с телефона"}</Text>
        <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
          <Button compact icon={FileAudio} label={file ? "Другой файл" : "Выбрать файл"} disabled={busy} onPress={() => void pickFile()} />
          <Button compact label="Проверить файл" disabled={busy || loading || !file}
            onPress={() => file && void run(() => previewFile(file))} />
        </View>
      </View>
      {busy ? <Text variant="small">Обрабатываем источник…</Text> : null}
      {notice ? <Text variant="small" style={{ color: colors.ok }}>{notice}</Text> : null}
      {error ? <Text variant="small" style={{ color: colors.danger }}>{error}</Text> : null}
      {proposals?.filter(proposal => !localOnly || proposal.kind === "local").map(proposal => (
        <View key={proposal.id} style={{ gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: colors.line }}>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>{proposal.preview?.title ?? "Предложение агента"}</Text>
            {proposal.preview?.duration != null ? <Text variant="small">{formatDuration(proposal.preview.duration)}</Text> : null}
          </View>
          {proposal.url ? <Text variant="small" style={{ color: colors.accent }} numberOfLines={1}
            onPress={() => void Linking.openURL(proposal.url!).catch(() => undefined)}>{proposal.url}</Text> : null}
          {proposal.reason ? <Text variant="small">{proposal.reason}</Text> : null}
          <Text variant="small">{proposal.preview
            ? proposal.kind === "local" ? "Файл проверен" : "YouTube подтвердил доступность"
            : "Ожидает проверки"}</Text>
          {proposal.preview?.warnings.map(warning => <Text key={warning} variant="small">{warning}</Text>)}
          <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap", marginTop: space.xs }}>
            {proposal.preview
              ? <Button compact kind="primary" label={localOnly ? "Добавить файл" : "Подтвердить замену"} disabled={busy}
                onPress={() => void run(() => resolve(proposal, "confirm"))} />
              : <Button compact label="Проверить источник" disabled={busy} onPress={() => void run(() => check(proposal))} />}
            <Button compact label={proposal.reason ? "Отклонить предложение" : "Отменить замену"} disabled={busy}
              onPress={() => void run(() => resolve(proposal, "decline"))} />
          </View>
        </View>
      ))}
    </Card>
  );
}
