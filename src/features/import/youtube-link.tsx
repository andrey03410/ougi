// Port of hibiki/apps/web/src/YoutubeSync.tsx: the linked-playlist panel (for the playlist screen)
// and the sync-mode setting (for settings).
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ExternalLink, Search } from "lucide-react-native";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Linking, Pressable, StyleSheet, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import type { ItemDto, LibraryPageDto, TagDto } from "@/lib/hibiki/contracts";
import { librarySearchSchema } from "@/lib/hibiki/contracts";
import { useCanEdit, useOffline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Card, Row, Skeleton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { colors, fonts, radius, space } from "@/ui/theme";
import { useTagList } from "@/features/tags/data";
import { Report } from "./youtube-notices";
import {
  dateTime, modeLabels, POLL_INTERVAL, syncChanged, youtubeKeys,
  type YoutubeLinkDto, type YoutubeLocalEdit, type YoutubeSyncMode,
} from "./youtube";

/** «YouTube-плейлисты» card of the site's settings: the sync mode for linked playlists. */
export function YoutubeSyncModeCard() {
  const canEdit = useCanEdit();
  const preference = useQuery({
    queryKey: youtubeKeys.preference,
    queryFn: ({ signal }) => api<{ mode: YoutubeSyncMode }>("/youtube-sync/preference", "GET", undefined, signal).then(r => r.mode),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function change(mode: YoutubeSyncMode) {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const updated = await api<{ mode: YoutubeSyncMode }>("/youtube-sync/preference", "PATCH", { mode });
      queryClient.setQueryData(youtubeKeys.preference, updated.mode);
      setSaved(true);
      void syncChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card>
      <Text variant="heading">YouTube-плейлисты</Text>
      <Text variant="caption">РЕЖИМ СИНХРОНИЗАЦИИ</Text>
      {preference.data ? (Object.keys(modeLabels) as YoutubeSyncMode[]).map(mode => (
        <Row key={mode} title={modeLabels[mode]} style={{ paddingHorizontal: 0, minHeight: 48 }}
          onPress={canEdit && !saving && mode !== preference.data ? () => void change(mode) : undefined}
          left={<View style={[styles.radio, mode === preference.data && styles.radioOn]} />} />
      )) : preference.isError ? <Text variant="small" style={{ color: colors.danger }}>{preference.error.message}</Text>
        : <Skeleton height={140} />}
      {saved ? <Text variant="small">Режим сохранён</Text> : null}
      {error ? <Text variant="small" style={{ color: colors.danger }}>{error}</Text> : null}
    </Card>
  );
}

function Details({ summary, children }: { summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(o => !o)} style={styles.summary}>
        {open ? <ChevronDown size={18} color={colors.text3} /> : <ChevronRight size={18} color={colors.text3} />}
        <Text variant="bodyStrong" style={{ flex: 1 }}>{summary}</Text>
      </Pressable>
      {open ? <View style={{ gap: space.xs }}>{children}</View> : null}
    </View>
  );
}

/** Titles of records by id: offline snapshot first, the rest from POST /library/items. */
function useTitles(ids: string[]) {
  const snapshot = useOffline(s => s.snapshot);
  const missing = useMemo(() => ids.filter(id => !snapshot[id]).slice(0, 100), [ids, snapshot]);
  const loaded = useQuery({
    queryKey: ["hibiki", "youtube-sync", "titles", missing],
    queryFn: ({ signal }) => api<{ items: ItemDto[] }>("/library/items", "POST", { ids: missing }, signal)
      .then(r => new Map(r.items.map(item => [item.id, item.title]))),
    enabled: missing.length > 0,
  });
  return (id: string) => snapshot[id]?.title ?? loaded.data?.get(id);
}

/**
 * «Связь с YouTube» of a playlist (site: YoutubeLinkedPlaylist). Renders nothing
 * for playlists without a link. The playlist screen embeds it for `youtubeLinked` playlists.
 */
export function YoutubeLinkPanel({ playlistId, tags, onChanged }: {
  playlistId: string; tags?: TagDto[]; onChanged?: () => void;
}) {
  const canEdit = useCanEdit();
  const path = `/playlists/${encodeURIComponent(playlistId)}/youtube-sync`;
  const query = useQuery({
    queryKey: youtubeKeys.link(playlistId),
    queryFn: ({ signal }) => api<{ link: YoutubeLinkDto | null }>(path, "GET", undefined, signal).then(r => r.link),
    refetchInterval: POLL_INTERVAL,
  });
  const link = query.data ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [limit, setLimit] = useState(100);
  const [picking, setPicking] = useState<"item" | "tag" | null>(null);
  const [pendingTag, setPendingTag] = useState<{ before: string | null; after: string } | null>(null);
  useEffect(() => { setPendingTag(null); setError(""); setMessage(""); }, [playlistId]);
  const tagList = useTagList(!tags);
  const knownTags = (tags ?? tagList.data ?? []).filter(t => !t.archived);
  const snapshotIds = useMemo(() => link?.snapshot.slice(0, limit).map(e => e.itemId) ?? [], [link, limit]);
  const additionIds = useMemo(() => link?.additions ?? [], [link]);
  const title = useTitles(useMemo(() => [...snapshotIds, ...additionIds], [snapshotIds, additionIds]));

  async function update(action: "check" | "apply" | "edit", data: unknown) {
    setBusy(true);
    setError("");
    setMessage("");
    const before = link;
    try {
      const updated = await api<YoutubeLinkDto>(action === "edit" ? path : `${path}/${action}`, action === "edit" ? "PATCH" : "POST", data);
      queryClient.setQueryData(youtubeKeys.link(playlistId), updated);
      if (!updated.error && action === "check" && !updated.preview && updated.lastAppliedAt === before?.lastAppliedAt)
        setMessage("Состав YouTube не изменился.");
      if (!updated.error && action === "apply")
        setMessage(updated.preview ? "Состав изменился. Проверьте новый предпросмотр."
          : updated.lastAppliedAt === before?.lastAppliedAt ? "Состав YouTube не изменился." : "Изменения применены.");
      if (action === "edit" || updated.lastAppliedAt !== before?.lastAppliedAt) {
        await queryClient.invalidateQueries({ queryKey: ["hibiki"], predicate: q => q.queryKey[1] !== "youtube-sync" });
        onChanged?.();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      void syncChanged();
      setBusy(false);
    }
  }
  const edit = (change: YoutubeLocalEdit) => void update("edit", change);

  if (!link) return query.error ? <Text variant="small" style={{ color: colors.danger }}>{query.error.message}</Text> : null;
  const hidden = new Set(link.hidden);
  const associated = new Set(link.snapshot.map(e => e.externalId));
  const disabled = busy || !canEdit;
  const tagName = (id: string | null) => (id ? knownTags.find(t => t.id === id)?.name ?? "Прежнее точное назначение" : "Без тега");

  return (
    <Card>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text variant="heading">Связь с YouTube</Text>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(link.url)} style={styles.link}>
            <Text variant="small" style={{ color: colors.accent }}>Исходный плейлист</Text>
            <ExternalLink size={14} color={colors.accent} />
          </Pressable>
        </View>
        <Button label={busy ? "Подождите…" : "Проверить сейчас"} disabled={disabled} onPress={() => void update("check", {})} />
      </View>
      <Text variant="small">{modeLabels[link.mode]}</Text>
      <Text variant="small">{link.lastCheckedAt ? "Последняя проверка " + dateTime(link.lastCheckedAt) : "Проверок ещё не было"}</Text>
      {message ? <Text>{message}</Text> : null}
      {link.error ? <Text variant="small" style={{ color: colors.danger }}>Не удалось обновить состав. {link.error}</Text> : null}
      {error ? <Text variant="small" style={{ color: colors.danger }}>{error}</Text> : null}
      {link.preview ? (
        <View style={styles.preview}>
          <Text variant="heading">Предпросмотр изменений</Text>
          <Report report={link.preview} />
          <Button label="Применить" kind="primary" disabled={disabled} onPress={() => void update("apply", { previewId: link.preview!.id })} />
        </View>
      ) : null}
      {link.report ? <Details summary="Последние применённые изменения"><Report report={link.report} /></Details> : null}
      <Details summary={`Позиции YouTube (${link.snapshot.length})${link.hidden.length ? ` · скрыто ${link.hidden.length}` : ""}`}>
        {link.snapshot.slice(0, limit).map(entry => {
          const isHidden = hidden.has(entry.externalId);
          return <ListLine key={entry.externalId} text={title(entry.itemId) ?? entry.title} dimmed={isHidden}
            action={isHidden ? "Показать" : "Скрыть"} disabled={disabled}
            onPress={() => edit({ type: isHidden ? "show" : "hide", externalId: entry.externalId })} />;
        })}
        {link.hidden.filter(id => !associated.has(id)).map(externalId => (
          <ListLine key={externalId} text={`${externalId} · позиция ушла с YouTube`} action="Снять скрытие" disabled={disabled}
            onPress={() => edit({ type: "show", externalId })} />
        ))}
        {limit < link.snapshot.length ? <Button label="Показать ещё позиции" onPress={() => setLimit(l => l + 100)} /> : null}
      </Details>
      <Details summary={`Локальные дополнения (${link.additions.length})`}>
        {link.additions.map(itemId => (
          <ListLine key={itemId} text={title(itemId) ?? "…"} action="Убрать из подборки" disabled={disabled}
            onPress={() => edit({ type: "remove", itemId })} />
        ))}
        <Button label="Добавить в конец" disabled={disabled} onPress={() => setPicking("item")} />
      </Details>
      <View style={{ gap: 6 }}>
        <Text variant="caption">ТЕГ ДЛЯ НОВЫХ ПОЗИЦИЙ YOUTUBE</Text>
        <Button label={tagName(pendingTag ? pendingTag.after || null : link.tagId)} disabled={disabled} onPress={() => setPicking("tag")} />
      </View>
      {pendingTag ? (
        <View style={styles.preview}>
          <Text variant="small">
            Текущие записи сохранят свои назначения. Для новых позиций будет использоваться {knownTags.find(t => t.id === pendingTag.after)?.name ?? "импорт без тега"}.
          </Text>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Button label="Отмена" style={{ flex: 1 }} onPress={() => setPendingTag(null)} />
            <Button label="Применить к новым позициям" kind="primary" style={{ flex: 2 }} disabled={disabled || link.tagId !== pendingTag.before}
              onPress={async () => { await update("edit", { type: "tag", tagId: pendingTag.after || null }); setPendingTag(null); }} />
          </View>
        </View>
      ) : null}
      <ItemSearchSheet visible={picking === "item"} onClose={() => setPicking(null)}
        excluded={new Set([...link.snapshot.map(e => e.itemId), ...link.additions])}
        onPick={item => { setPicking(null); edit({ type: "add", itemId: item.id }); }} />
      <Sheet visible={picking === "tag"} onClose={() => setPicking(null)} title="Тег для новых позиций YouTube">
        <View style={{ marginHorizontal: -space.lg }}>
          {[{ id: "", name: "Без тега" }, ...knownTags].map(tag => (
            <Row key={tag.id} title={tag.name} onPress={() => {
              setPicking(null);
              setPendingTag(tag.id === (link.tagId ?? "") ? null : { before: link.tagId, after: tag.id });
            }} left={<View style={[styles.radio, (pendingTag?.after ?? link.tagId ?? "") === tag.id && styles.radioOn]} />} />
          ))}
        </View>
      </Sheet>
    </Card>
  );
}

function ListLine({ text, action, onPress, disabled, dimmed }: { text: string; action: string; onPress: () => void; disabled?: boolean; dimmed?: boolean }) {
  return (
    <View style={styles.line}>
      <Text variant="small" numberOfLines={2} style={{ flex: 1, color: dimmed ? colors.text4 : colors.text2 }}>{text}</Text>
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={6} style={[styles.action, disabled && { opacity: 0.4 }]}>
        <Text variant="small" style={{ color: colors.accent }}>{action}</Text>
      </Pressable>
    </View>
  );
}

/** «Запись из медиатеки» picker of the site's ItemSelect: search by text. */
function ItemSearchSheet({ visible, onClose, excluded, onPick }: {
  visible: boolean; onClose: () => void; excluded: Set<string>; onPick: (item: ItemDto) => void;
}) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const results = useQuery({
    queryKey: ["hibiki", "youtube-sync", "picker", query],
    queryFn: ({ signal }) => api<LibraryPageDto>("/library/page", "POST",
      { filters: librarySearchSchema.parse({ query, sort: query ? "title-asc" : "added-desc" }) }, signal),
    enabled: visible,
  });
  const items = (results.data?.items ?? []).filter(item => !excluded.has(item.id));
  return (
    <Sheet visible={visible} onClose={onClose} title="Запись из медиатеки" full>
      <View style={styles.search}>
        <Search size={16} color={colors.text3} />
        <TextInput value={text} onChangeText={setText} placeholder="Название" placeholderTextColor={colors.text4}
          selectionColor={colors.accent} style={styles.searchInput} autoFocus />
      </View>
      {results.isPending ? <Skeleton height={44} /> : results.isError ? <Text variant="small" style={{ color: colors.danger }}>{results.error.message}</Text> : null}
      <View style={{ marginHorizontal: -space.lg }}>
        {items.slice(0, 50).map(item => <Row key={item.id} title={item.title} onPress={() => onPick(item)} />)}
      </View>
      {results.data && !items.length ? <Text variant="small">Ничего не найдено</Text> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  link: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32 },
  summary: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
  preview: { gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.s1 },
  line: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
  action: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.xs },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.text3 },
  radioOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md, paddingLeft: space.md },
  searchInput: { flex: 1, minHeight: 44, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
});
