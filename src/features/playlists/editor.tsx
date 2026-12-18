import { useQuery } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { Check, CheckCircle2, ChevronDown, ChevronRight, Film, Music2, Sparkles } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PlaylistDefinition, PlaylistDto } from "@/lib/hibiki/contracts";
import { humanDuration, mediaWord } from "@/lib/format";
import { useCanEdit } from "@/lib/offline";
import { Button, Card, Empty, Field, Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";
import { fetchPlayback, fetchPlaylist, fetchPreview, savePlaylist, useCatalog, useHistoryPreference, type Preview } from "./api";
import { OFFLINE_HINT } from "./catalog-actions";
import { ChoiceField } from "./choice-sheet";
import { compositionDelta, SORTS } from "./model";
import { RuleEditor } from "./rule-editor";

/** Route /playlist/edit: new playlist, editing (id) or a manual copy of another playlist (copyOf). */
export function PlaylistEditorScreen({ id, copyOf }: { id?: string; copyOf?: string }) {
  const existing = useQuery({ queryKey: ["hibiki", "playlist", id, "edit"], queryFn: () => fetchPlaylist(id!), enabled: !!id, gcTime: 0 });
  const copy = useQuery({ queryKey: ["hibiki", "playlist", copyOf, "copy"], queryFn: () => fetchPlayback(copyOf!), enabled: !!copyOf, gcTime: 0 });
  const title = id ? "Настроить плейлист" : "Новый плейлист";
  const failed = existing.error ?? copy.error;
  if ((id && !existing.data) || (copyOf && !copy.data)) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        {failed ? (
          <Empty title="Не удалось загрузить плейлист" text={failed instanceof Error ? failed.message : undefined}
            action={<Button label="Повторить" onPress={() => void (id ? existing.refetch() : copy.refetch())} />} />
        ) : <View style={{ padding: space.xl }}><ActivityIndicator color={colors.accent} /></View>}
      </>
    );
  }
  return <EditorForm playlist={existing.data} initialIds={copy.data?.ids} />;
}

function EditorForm({ playlist, initialIds }: { playlist?: PlaylistDto; initialIds?: string[] }) {
  const canEdit = useCanEdit();
  const insets = useSafeAreaInsets();
  const catalog = useCatalog();
  const library = useMemo(() => ({ tags: catalog.data?.tags ?? [], playlists: catalog.data?.playlists ?? [] }), [catalog.data]);
  const youtube = !!playlist?.youtubeLinked;
  const [editRules, setEditRules] = useState(!youtube && initialIds === undefined);
  const [title, setTitle] = useState(playlist?.title ?? "");
  const [description, setDescription] = useState(playlist?.description ?? "");
  const [definition, setDefinition] = useState<PlaylistDefinition>(
    playlist?.definition ?? { version: 1, rule: { type: "items", ids: initialIds ?? [] }, sort: "source" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [saved, setSaved] = useState<Preview["items"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openReason, setOpenReason] = useState<string | null>(null);
  const [showDelta, setShowDelta] = useState(false);
  const [showExcluded, setShowExcluded] = useState(false);

  const savedKey = useMemo(() => playlist && JSON.stringify(playlist.definition), [playlist]);
  const draftKey = useMemo(() => JSON.stringify(definition), [definition]);
  const changed = !!playlist && draftKey !== savedKey;
  const needsHistory = !youtube && (definition.sort === "last-started" || !!preview?.hasHistoryRules);
  const history = useHistoryPreference(needsHistory);
  const delta = useMemo(() => (changed && saved && preview ? compositionDelta(saved, preview.items) : undefined), [changed, saved, preview]);

  // The composition before changes, for «Добавится / Уйдёт».
  useEffect(() => {
    if (!playlist || !editRules || saved) return;
    const controller = new AbortController();
    fetchPreview(playlist.definition, playlist.id, controller.signal).then(r => setSaved(r.items)).catch(() => undefined);
    return () => controller.abort();
  }, [playlist, editRules, saved]);

  useEffect(() => {
    if (!editRules) return;
    const controller = new AbortController();
    setPreviewBusy(true);
    const timer = setTimeout(() => {
      fetchPreview(definition, playlist?.id, controller.signal)
        .then(result => { if (!controller.signal.aborted) { setPreview(result); setPreviewError(""); } })
        .catch(e => { if (!controller.signal.aborted) { setPreviewError(e instanceof Error ? e.message : String(e)); setPreview(null); } })
        .finally(() => { if (!controller.signal.aborted) setPreviewBusy(false); });
    }, 350);
    return () => { controller.abort(); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, editRules, playlist?.id]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = await savePlaylist({ title: title.trim(), description, definition: youtube ? playlist!.definition : definition }, playlist?.id);
      toast(playlist ? "Плейлист обновлён" : "Плейлист создан");
      if (playlist) router.back();
      else router.replace({ pathname: "/playlist/[id]", params: { id: result.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const disabled = !canEdit || !title.trim() || (editRules && (!!previewError || previewBusy || !preview));
  const screenTitle = youtube ? "Название и описание" : playlist ? "Настроить плейлист" : "Новый плейлист";
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100}>
      <Stack.Screen options={{ title: screenTitle }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
        {editRules ? <Text variant="small">Выберите записи или задайте связи. Состав проверяется сразу.</Text> : null}
        <Field label="Название" value={title} onChangeText={setTitle} maxLength={200} placeholder="Например, Для тихого вечера" autoFocus={!playlist} />
        <Field label="Описание · необязательно" value={description} onChangeText={setDescription} maxLength={2000} multiline
          placeholder="Как звучит эта подборка?" />
        {!editRules && initialIds ? (
          <View style={styles.between}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>{initialIds.length} {mediaWord(initialIds.length)} в порядке выбора</Text>
            <Button compact label="Настроить состав" onPress={() => setEditRules(true)} />
          </View>
        ) : null}
        {editRules ? (
          <>
            <View style={styles.between}>
              <Text variant="heading">Правила состава</Text>
              <Sparkles size={16} color={colors.accent} />
            </View>
            <RuleEditor library={library} rule={definition.rule} playlistId={playlist?.id}
              onChange={rule => setDefinition(old => ({ ...old, rule, manualOrder: undefined }))} />
            <ChoiceField label="Порядок записей" value={definition.sort} options={SORTS}
              onChange={sort => setDefinition(old => ({ ...old, sort, manualOrder: undefined }))} />
            <Card style={{ gap: space.sm }}>
              <Text variant="caption">ПРЕДПРОСМОТР</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                {previewBusy ? <ActivityIndicator size="small" color={colors.accent} /> : null}
                <Text variant="title">
                  {previewBusy ? "Проверяем состав" : preview ? `${preview.total} ${mediaWord(preview.total)}` : "Проверьте правила"}
                </Text>
              </View>
              {preview ? <Text variant="small">{humanDuration(preview.duration)} · без повторов</Text> : null}
              {delta && !previewBusy ? (
                <Disclosure open={showDelta} onToggle={() => setShowDelta(v => !v)}
                  label={`Добавится: ${delta.added.length} · Уйдёт: ${delta.removed.length}`}>
                  {delta.added.slice(0, 100).map(item => <Text key={`+${item.id}`} variant="small" style={{ color: colors.ok }}>+ {item.title}</Text>)}
                  {delta.removed.slice(0, 100).map(item => <Text key={`-${item.id}`} variant="small" style={{ color: colors.danger }}>− {item.title}</Text>)}
                </Disclosure>
              ) : null}
              {previewError ? <Text variant="small" style={{ color: colors.danger }}>{previewError}</Text> : null}
              {needsHistory ? (
                <View style={{ gap: 4 }}>
                  {preview?.hasHistoryRules ? <Text variant="small">Условию «Давно не включал» нужен хотя бы один учтённый запуск. Условия «Ещё не слушал» и «Ни разу не дослушал» включают записи без истории.</Text> : null}
                  {definition.sort === "last-started" ? <Text variant="small">Записи без учтённых запусков идут в конце списка.</Text> : null}
                  {history.data?.enabled === false ? <Text variant="small">Сбор истории выключен. Правила используют сохранённую сводку.</Text> : null}
                  {history.data?.resetAt ? <Text variant="small">Сводку сбросили {new Date(history.data.resetAt).toLocaleDateString("ru-RU")}.</Text> : null}
                </View>
              ) : null}
              {preview?.items.slice(0, 100).map(item => (
                <Pressable key={item.id} onPress={() => setOpenReason(openReason === item.id ? null : item.id)} style={styles.previewRow}
                  accessibilityRole="button" accessibilityLabel={`${item.title}: почему в составе`}>
                  <View style={styles.previewHead}>
                    {item.kind === "video" ? <Film size={15} color={colors.text3} /> : <Music2 size={15} color={colors.text3} />}
                    <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>{item.title}</Text>
                    <ChevronRight size={13} color={colors.text3} style={openReason === item.id ? { transform: [{ rotate: "90deg" }] } : undefined} />
                  </View>
                  {openReason === item.id ? <Text variant="small">{preview.reasons[item.id]?.join(" · ")}</Text> : null}
                </Pressable>
              ))}
              {preview && preview.items.length > 100 ? <Text variant="small">…и ещё {preview.items.length - 100}</Text> : null}
              {preview && !preview.items.length ? <Text variant="small">Правила верны, но пока не выбирают записи. Добавьте записи или измените условия.</Text> : null}
              {preview?.excluded.length ? (
                <Disclosure open={showExcluded} onToggle={() => setShowExcluded(v => !v)} label={`Исключено: ${preview.excluded.length}`}>
                  {preview.excluded.slice(0, 100).map(i => (
                    <View key={i.id}><Text variant="bodyStrong">{i.title}</Text><Text variant="small">{i.reasons.join(" · ")}</Text></View>
                  ))}
                </Disclosure>
              ) : null}
              <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
                <CheckCircle2 size={15} color={colors.ok} />
                <Text variant="small" style={{ flex: 1 }}>Ссылки и циклы проверяются перед сохранением.</Text>
              </View>
            </Card>
          </>
        ) : null}
        {error ? <Text variant="small" style={{ color: colors.danger }}>{error}</Text> : null}
        {!canEdit ? <Text variant="small">{OFFLINE_HINT}</Text> : null}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <Button label="Отмена" style={{ flex: 1 }} onPress={() => router.back()} />
        <Button kind="primary" icon={Check} style={{ flex: 2 }} busy={busy} disabled={disabled}
          label={busy ? "Сохраняем…" : playlist ? "Сохранить изменения" : "Создать плейлист"} onPress={() => void submit()} />
      </View>
    </KeyboardAvoidingView>
  );
}

function Disclosure({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Pressable onPress={onToggle} style={styles.disclosure} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        {open ? <ChevronDown size={15} color={colors.text2} /> : <ChevronRight size={15} color={colors.text2} />}
        <Text variant="bodyStrong">{label}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  previewRow: { minHeight: 44, justifyContent: "center", gap: 2, paddingVertical: 6 },
  previewHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  disclosure: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  footer: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line, backgroundColor: colors.bg },
});
