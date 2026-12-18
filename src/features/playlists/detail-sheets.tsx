import { router } from "expo-router";
import { Copy, Download, RefreshCw, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import type { ResolvedPlaylist } from "@/lib/hibiki/contracts";
import { formatBytes, mediaWord } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { Button, Field, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { confirm } from "@/ui/confirm";
import { toast, toastError } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { createShareExport, deletePlaylist, estimateShareExport, fetchExclusions, saveNote, type ExportEstimate } from "./api";
import { afterSheet, OFFLINE_HINT } from "./catalog-actions";

type Excluded = ResolvedPlaylist["excluded"];

/** «Не вошли в плейлист: N» (site PlaylistExclusions), 100 per page. */
export function ExclusionsSheet({ id, visible, onClose, count, inline, version }: {
  id: string; visible: boolean; onClose: () => void; count: number; inline?: Excluded; version: string;
}) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ total: number; entries: Excluded }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!visible) return;
    if (inline) { setPage({ total: inline.length, entries: inline.slice(offset, offset + 100) }); return; }
    let active = true;
    setPage(undefined);
    setError("");
    fetchExclusions(id, offset).then(result => {
      if (!active) return;
      if (!result.entries.length && offset > 0) setOffset(0);
      else setPage(result);
    }).catch(e => active && setError(e instanceof Error ? e.message : String(e)));
    return () => { active = false; };
  }, [id, visible, offset, attempt, inline, version]);
  return (
    <Sheet visible={visible} onClose={onClose} title={`Не вошли в плейлист: ${count}`} full>
      {page?.entries.map(item => (
        <View key={item.id} style={{ gap: 2 }}>
          <Text variant="bodyStrong">{item.title}</Text>
          <Text variant="small">{item.reasons.join(" · ")}</Text>
        </View>
      ))}
      {error ? <>
        <Text variant="small" style={{ color: colors.danger }}>{error}</Text>
        <Button label="Повторить" onPress={() => setAttempt(n => n + 1)} />
      </> : !page ? <ActivityIndicator color={colors.accent} /> : null}
      <View style={{ flexDirection: "row", gap: space.sm }}>
        {page && offset > 0 ? <Button label="Назад" style={{ flex: 1 }} onPress={() => setOffset(n => Math.max(0, n - 100))} /> : null}
        {page && offset + page.entries.length < page.total ? <Button label="Далее" style={{ flex: 1 }} onPress={() => setOffset(n => n + 100)} /> : null}
      </View>
    </Sheet>
  );
}

/** «Почему в плейлисте» of one record. */
export function ReasonsSheet({ title, reasons, onClose }: { title?: string; reasons?: string[]; onClose: () => void }) {
  return (
    <Sheet visible={!!reasons} onClose={onClose} title="Почему в плейлисте">
      {title ? <Text variant="bodyStrong">{title}</Text> : null}
      <Text variant="body">{reasons?.join(" · ")}</Text>
    </Sheet>
  );
}

/** Personal note of the playlist (site NoteEditor kind="playlist"). */
export function NoteSheet({ id, visible, saved, onClose }: { id: string; visible: boolean; saved: string; onClose: () => void }) {
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const canEdit = useCanEdit();
  useEffect(() => { if (visible) setDraft(saved); }, [visible, saved]);
  async function store(text: string) {
    setBusy(true);
    try {
      await saveNote("playlist", id, text);
      toast(text.trim() ? "Заметка сохранена" : "Заметка удалена");
      onClose();
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Заметка"
      footer={<>
        {saved ? <Button kind="danger" label="Удалить" style={{ flex: 1 }} disabled={busy || !canEdit} onPress={() => void store("")} /> : null}
        <Button kind="primary" label="Сохранить заметку" style={{ flex: 2 }} busy={busy}
          disabled={!canEdit || draft === saved} onPress={() => void store(draft)} />
      </>}>
      <Field label="Личный текст" value={draft} onChangeText={setDraft} multiline maxLength={4000} editable={canEdit && !busy} />
      {!canEdit ? <Text variant="small">{OFFLINE_HINT}</Text> : null}
    </Sheet>
  );
}

const missingReason: Record<string, string> = {
  youtube_only: "Только ссылка YouTube", shared_only: "Доступ по чужой ссылке", no_source: "Нет источников",
  missing_file: "Файл недоступен", no_file: "Файл недоступен",
};

/** «Скачать для друзей» (site ShareExportModal): an export job with the playlist's files. */
export function ExportSheet({ id, title, visible, onClose }: { id: string; title: string; visible: boolean; onClose: () => void }) {
  const [name, setName] = useState(title);
  const [estimate, setEstimate] = useState<ExportEstimate>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setName(title);
    setEstimate(undefined);
    setError("");
    estimateShareExport(id).then(e => active && setEstimate(e)).catch(e => active && setError(e instanceof Error ? e.message : String(e)));
    return () => { active = false; };
  }, [id, title, visible, attempt]);
  async function create() {
    setBusy(true);
    try {
      await createShareExport(id, name);
      onClose();
      toast("Экспорт запущен. Ссылка на скачивание появится в заданиях.");
      router.push("/jobs");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  const skipped = estimate?.skipped ?? [];
  return (
    <Sheet visible={visible} onClose={onClose} title="Скачать для друзей"
      footer={<>
        <Button label="Отмена" style={{ flex: 1 }} onPress={onClose} disabled={busy} />
        <Button kind="primary" icon={Download} label="Создать файл" style={{ flex: 2 }} busy={busy}
          disabled={!estimate?.items} onPress={() => void create()} />
      </>}>
      <Text variant="small">Аудио, видео и карточки выбранных записей. В ZIP будет плейлист для обычного проигрывателя.</Text>
      <Field label="Название подборки" value={name} onChangeText={setName} maxLength={200} />
      {error ? <>
        <Text variant="small" style={{ color: colors.danger }}>{error}</Text>
        <Button compact label="Повторить оценку" onPress={() => setAttempt(n => n + 1)} />
      </> : !estimate ? <Text variant="small">Считаем объём…</Text> : (
        <Text variant="body">
          {estimate.items.toLocaleString("ru-RU")} {mediaWord(estimate.items)} · {estimate.bytes > 0 ? `около ${formatBytes(estimate.bytes)}` : "без медиафайлов"}
        </Text>
      )}
      {skipped.length ? (
        <View style={{ gap: 4 }}>
          <Text variant="caption">ПРОПУЩЕНО {skipped.length} {mediaWord(skipped.length).toUpperCase()}</Text>
          {skipped.slice(0, 50).map(entry => (
            <Text key={entry.itemId} variant="small" numberOfLines={1}>
              {entry.title || "Запись"} — {missingReason[entry.reason] ?? "Нет собственного доступного источника"}
            </Text>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

/** ⋯ of the playlist page: the site's actions popover plus copy and refresh. */
export function MoreSheet({ id, title, visible, onClose, onRefresh, onExport, canCopy }: {
  id: string; title: string; visible: boolean; onClose: () => void; onRefresh: () => void; onExport: () => void; canCopy: boolean;
}) {
  const canEdit = useCanEdit();
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!(await confirm("Удалить плейлист?", `«${title}» исчезнет из подборок. Записи останутся в медиатеке.`))) return;
    setBusy(true);
    try {
      await deletePlaylist(id);
      onClose();
      toast("Плейлист удалён");
      router.canGoBack() ? router.back() : router.replace("/playlists");
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Действия с плейлистом">
      <Button icon={RefreshCw} label="Обновить состав" onPress={() => { onClose(); onRefresh(); }} />
      <Button icon={Copy} label="Сделать ручную копию" disabled={!canEdit || !canCopy}
        onPress={() => { onClose(); router.push({ pathname: "/playlist/edit", params: { copyOf: id } }); }} />
      <Button icon={Download} label="Скачать для друзей" disabled={!canEdit} onPress={() => { onClose(); afterSheet(onExport); }} />
      <Button icon={Trash2} kind="danger" label="Удалить плейлист" busy={busy} disabled={!canEdit} onPress={() => void remove()} />
      {!canEdit ? <Text variant="small">{OFFLINE_HINT}</Text> : null}
    </Sheet>
  );
}
