import { router } from "expo-router";
import { AlertTriangle, Check, Film, HardDrive, ListMusic, Pause, Play, RefreshCw, Trash2, Wifi } from "lucide-react-native";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ItemRow } from "@/features/common/item-row";
import { rowFromOffline } from "@/features/common/rows";
import { DownloadButton } from "@/features/downloads/download-button";
import { clearCache, freeSpace, pauseDownloads, removeAllDownloads, resumeDownloads, setSubscriptionVideo, sync, unsubscribe,
  updateSettings, useOffline, type Subscription } from "@/lib/offline";
import { entryFromOffline, playEntries } from "@/lib/player";
import { formatBytes, mediaWord, plural } from "@/lib/format";
import { Button, Card, Empty, IconButton, ProgressBar, Section, Segmented, Text } from "@/ui/primitives";
import { confirm } from "@/ui/confirm";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";

type Tab = "records" | "sources" | "settings";

/** «Скачанное» (P03): what is on the phone, what is downloading, and how. */
export default function DownloadsScreen() {
  const [tab, setTab] = useState<Tab>("records");
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md }}>
        <Text variant="hero">Скачанное</Text>
        <Status />
        <Segmented value={tab} onChange={setTab}
          options={[{ value: "records", label: "Записи" }, { value: "sources", label: "Загрузки" }, { value: "settings", label: "Настройки" }]} />
      </View>
      {tab === "records" ? <Records /> : tab === "sources" ? <Sources /> : <Settings />}
    </SafeAreaView>
  );
}

function Status() {
  const phase = useOffline(s => s.phase);
  const message = useOffline(s => s.message);
  const totals = useOffline(s => s.totals);
  const active = useOffline(s => s.active);
  const lastSync = useOffline(s => s.lastSync);
  const online = useOffline(s => s.online);
  const text =
    phase === "library" || phase === "playlists" ? "Обновляем список медиатеки…" :
    phase === "files" && active[0] ? `Скачиваем «${active[0].title}»${active.length > 1 ? ` и ещё ${active.length - 1}` : ""}` :
    phase === "waiting-wifi" ? `Ждём Wi‑Fi: ${totals.queued} ${plural(totals.queued, "файл", "файла", "файлов")} в очереди` :
    phase === "offline" || !online ? "Нет сети — играет только скачанное" :
    phase === "error" ? message ?? "Синхронизация не удалась" :
    totals.queued ? `В очереди ${totals.queued} ${plural(totals.queued, "файл", "файла", "файлов")}` : "Всё скачано";
  // The whole queue, not one file: several are downloaded at once.
  const all = totals.bytes + totals.queuedBytes;
  const progress = phase === "files" && all ? totals.bytes / all : null;
  const tone = phase === "error" ? colors.danger : phase === "waiting-wifi" || !online ? colors.warn : colors.text2;
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        {phase === "error" ? <AlertTriangle size={18} color={colors.danger} /> : phase === "waiting-wifi" ? <Wifi size={18} color={colors.warn} /> :
          totals.queued ? <RefreshCw size={18} color={colors.accent} /> : <Check size={18} color={colors.ok} />}
        <Text variant="bodyStrong" style={{ flex: 1, color: tone }} numberOfLines={2}>{text}</Text>
        {phase === "files" ? <IconButton icon={Pause} label="Приостановить" onPress={pauseDownloads} /> :
          totals.queued && online ? <IconButton icon={Play} label="Продолжить скачивание" onPress={resumeDownloads} /> : null}
      </View>
      {progress !== null ? <ProgressBar value={progress} /> : null}
      <Text variant="small">
        На телефоне {formatBytes(totals.bytes)} · кэш {formatBytes(totals.cacheBytes)} · свободно {Number.isFinite(freeSpace()) ? formatBytes(freeSpace()) : "—"}
        {totals.queued ? ` · осталось ${formatBytes(totals.queuedBytes)}` : ""}
        {lastSync ? ` · обновлено ${new Date(lastSync).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
      </Text>
    </Card>
  );
}

function Records() {
  const items = useOffline(s => s.items);
  const snapshot = useOffline(s => s.snapshot);
  const order = useOffline(s => s.snapshotOrder);
  const [refreshing, setRefreshing] = useState(false);
  const rows = useMemo(() => order.filter(id => items[id]?.holders && items[id]!.state !== "unavailable" && snapshot[id]).map(id => snapshot[id]!), [order, items, snapshot]);
  const done = rows.filter(r => items[r.id]?.state === "done");
  if (!rows.length) return <Empty title="На телефоне пусто" text="Скачайте запись, плейлист или всю медиатеку кнопкой «Скачать»."
    action={<Button label="Открыть медиатеку" onPress={() => router.navigate("/")} />} />;
  const play = (startId?: string, shuffle = false) => {
    const list = done.map(entryFromOffline);
    playEntries(list, Math.max(0, list.findIndex(e => e.id === startId)), { shuffle });
  };
  return (
    <FlatList
      data={rows}
      keyExtractor={r => r.id}
      getItemLayout={(_, i) => ({ length: 68, offset: 68 * i, index: i })}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={async () => { setRefreshing(true); await sync("pull"); setRefreshing(false); }} />}
      ListHeaderComponent={
        <View style={{ flexDirection: "row", gap: space.sm, padding: space.lg }}>
          <Button kind="primary" icon={Play} label={`Играть ${done.length}`} onPress={() => play()} disabled={!done.length} style={{ flex: 1 }} />
          <Button label="Перемешать" onPress={() => play(undefined, true)} disabled={!done.length} style={{ flex: 1 }} />
        </View>}
      renderItem={({ item }) => {
        const state = items[item.id];
        return (
          <View>
            <ItemRow item={rowFromOffline(item)} onPress={() => state?.state === "done" ? play(item.id) : toast("Запись ещё не скачана")}
              onLongPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })} />
            {state && state.state !== "done" && state.state !== "unavailable" && state.progress > 0 ?
              <View style={{ position: "absolute", left: 76, right: space.lg, bottom: 6 }}><ProgressBar value={state.progress} height={2} /></View> : null}
          </View>
        );
      }}
    />
  );
}

function Sources() {
  const subscriptions = useOffline(s => s.subscriptions);
  const playlistIds = useOffline(s => s.playlistIds);
  const items = useOffline(s => s.items);
  const order = useOffline(s => s.snapshotOrder);
  if (!subscriptions.length) return <Empty title="Нет загрузок" text="Здесь появятся плейлисты, записи и вся медиатека, которые вы скачали." />;
  const idsOf = (sub: Subscription) => sub.kind === "all" ? order : sub.kind === "playlist" ? playlistIds[sub.target] ?? [] : [sub.target];
  return (
    <FlatList
      data={subscriptions}
      keyExtractor={s => `${s.kind}:${s.target}`}
      contentContainerStyle={{ padding: space.lg, gap: space.md }}
      renderItem={({ item: sub }) => {
        const ids = idsOf(sub);
        const done = ids.filter(id => items[id]?.state === "done").length;
        const unavailable = ids.filter(id => items[id]?.state === "unavailable").length;
        const failed = ids.filter(id => items[id]?.state === "failed").length;
        const total = ids.length - unavailable;
        const Icon = sub.kind === "playlist" ? ListMusic : sub.kind === "all" ? HardDrive : Film;
        return (
          <Card style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Icon size={20} color={colors.accent} />
              <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}
                onPress={() => sub.kind === "playlist" ? router.push({ pathname: "/playlist/[id]", params: { id: sub.target } }) :
                  sub.kind === "item" ? router.push({ pathname: "/item/[id]", params: { id: sub.target } }) : undefined}>
                {sub.kind === "all" ? "Вся медиатека" : sub.title}
              </Text>
              <IconButton icon={Trash2} label="Удалить с телефона" color={colors.text3} onPress={async () => {
                if (await confirm("Удалить с телефона?", "Файлы, которые нужны другим загрузкам, останутся.", "Удалить", true)) await unsubscribe(sub.kind, sub.target);
              }} />
            </View>
            <ProgressBar value={total ? done / total : 1} color={failed ? colors.warn : colors.accent} />
            <Text variant="small">
              {done} из {total} {mediaWord(total)}{unavailable ? ` · ${unavailable} только YouTube` : ""}{failed ? ` · ${failed} с ошибкой` : ""}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Text variant="small" style={{ flex: 1 }}>С видео</Text>
              <Switch value={sub.video} onValueChange={v => void setSubscriptionVideo(sub.kind, sub.target, v)}
                trackColor={{ true: colors.accent, false: colors.s3 }} thumbColor={colors.text} accessibilityLabel="Скачивать с видео" />
            </View>
          </Card>
        );
      }}
    />
  );
}

const cacheOptions = [0, 512 * 1024 ** 2, 2 * 1024 ** 3, 5 * 1024 ** 3];

function Settings() {
  const settings = useOffline(s => s.settings);
  const totals = useOffline(s => s.totals);
  const order = useOffline(s => s.snapshotOrder);
  return (
    <FlatList data={[]} renderItem={() => null} contentContainerStyle={{ padding: space.lg, gap: space.lg }}
      ListHeaderComponent={<View style={{ gap: space.lg }}>
        <Section title="Сеть">
          <Toggle title="Разрешить мобильный интернет" text="По умолчанию файлы качаются только по Wi‑Fi. Список медиатеки обновляется в любой сети."
            value={settings.allowCellular} onChange={v => void updateSettings({ allowCellular: v })} />
          <Toggle title="Скачивать с видео по умолчанию" text="Начальное значение переключателя «С видео» при новой загрузке."
            value={settings.videoDefault} onChange={v => void updateSettings({ videoDefault: v })} />
        </Section>
        <Section title="Вся медиатека">
          <Text variant="small">Подписка на всю медиатеку: новые записи скачиваются сами, удалённые — удаляются.</Text>
          <DownloadButton kind="all" target="all" title="Вся медиатека" ids={order} />
        </Section>
        <Section title="Кэш прослушанного">
          <Text variant="small">Записи, прослушанные по сети, остаются на телефоне для повторного прослушивания. Сейчас {formatBytes(totals.cacheBytes)}.</Text>
          <Segmented value={String(settings.cacheLimit)} onChange={v => void updateSettings({ cacheLimit: Number(v) })}
            options={cacheOptions.map(v => ({ value: String(v), label: v ? formatBytes(v) : "Выкл" }))} />
          <Button label="Очистить кэш" icon={Trash2} onPress={async () => { await clearCache(); toast("Кэш очищен"); }} />
        </Section>
        <Section title="Хранилище">
          <Button kind="danger" label="Удалить все загрузки" icon={Trash2} onPress={async () => {
            if (await confirm("Удалить все загрузки?", `С телефона удалятся ${formatBytes(totals.bytes)} скачанных файлов и все подписки. Сервер не затрагивается.`, "Удалить", true)) {
              await removeAllDownloads();
              toast("Загрузки удалены");
            }
          }} />
        </Section>
      </View>} />
  );
}

function Toggle({ title, text, value, onChange }: { title: string; text: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="small">{text}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.s3 }} thumbColor={colors.text} accessibilityLabel={title} />
    </View>
  );
}
