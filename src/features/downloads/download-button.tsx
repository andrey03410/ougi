import { CheckCircle2, Download, Loader } from "lucide-react-native";
import { useState } from "react";
import { Switch, View } from "react-native";
import { estimate, freeSpace, subscribe, subscriptionOf, unsubscribe, useOffline, type SubscriptionKind } from "@/lib/offline";
import { formatBytes, mediaWord } from "@/lib/format";
import { Button, IconButton, Text } from "@/ui/primitives";
import { Sheet } from "@/ui/sheet";
import { confirm } from "@/ui/confirm";
import { toast } from "@/ui/toast";
import { colors, space } from "@/ui/theme";

/**
 * «Скачать» for a record, a playlist or the whole library (P02): asks with or
 * without video, shows the size and free space, and removes the subscription again.
 */
export function DownloadButton({ kind, target, title, ids, variant = "button" }: {
  kind: SubscriptionKind; target: string; title: string;
  /** Records the subscription would hold, for the size estimate. */
  ids: string[];
  variant?: "button" | "icon";
}) {
  const sub = useOffline(s => s.subscriptions.find(x => x.kind === kind && x.target === target));
  const items = useOffline(s => s.items);
  const videoDefault = useOffline(s => s.settings.videoDefault);
  const [open, setOpen] = useState(false);
  const [video, setVideo] = useState(videoDefault);
  const [busy, setBusy] = useState(false);
  const done = sub && ids.length > 0 && ids.every(id => items[id]?.state === "done" || items[id]?.state === "unavailable");
  // A record already kept by another download (a playlist, «всё») is on the phone too.
  const heldElsewhere = !sub && ids.length > 0 && ids.every(id => items[id]?.state === "done" && (items[id]?.holders ?? 0) > 0);
  const label = sub ? (done ? "Скачано" : "Скачивается") : heldElsewhere ? "На телефоне" : "Скачать";
  const icon = sub ? (done ? CheckCircle2 : Loader) : heldElsewhere ? CheckCircle2 : Download;
  const est = open ? estimate(ids, video) : null;
  const free = open ? freeSpace() : 0;

  async function remove() {
    if (!(await confirm("Удалить с телефона?", `«${title}» перестанет храниться на телефоне. Файлы, которые держат другие загрузки, останутся.`))) return;
    await unsubscribe(kind, target);
    toast("Удалено с телефона");
  }
  async function start() {
    setBusy(true);
    try {
      await subscribe(kind, target, title, video);
      setOpen(false);
      toast("Скачивание началось — прогресс в «Скачанном»");
    } finally {
      setBusy(false);
    }
  }
  const onPress = () => (sub ? remove() : (setVideo(videoDefault), setOpen(true)));
  return (
    <>
      {variant === "icon" ? (
        <IconButton icon={icon} label={sub ? "Удалить с телефона" : heldElsewhere ? "На телефоне" : "Скачать"} onPress={onPress}
          color={done || heldElsewhere ? colors.ok : sub ? colors.accent : colors.text} />
      ) : (
        <Button compact icon={icon} label={label} onPress={onPress} kind={sub ? "subtle" : "subtle"} />
      )}
      <Sheet visible={open} onClose={() => setOpen(false)} title={`Скачать «${title}»`}
        footer={<>
          <Button label="Отмена" onPress={() => setOpen(false)} style={{ flex: 1 }} />
          <Button kind="primary" label="Скачать" icon={Download} busy={busy} style={{ flex: 1 }} onPress={start}
            disabled={!!est && est.items === 0} />
        </>}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">С видео</Text>
            <Text variant="small">Видеозаписи и видеоряд песен. Без видео — только звук в исходном качестве.</Text>
          </View>
          <Switch value={video} onValueChange={setVideo} trackColor={{ true: colors.accent, false: colors.s3 }} thumbColor={colors.text}
            accessibilityLabel="Скачивать с видео" />
        </View>
        {heldElsewhere ? (
          <Text variant="small">Уже на телефоне в составе другой загрузки. Отдельная загрузка сохранит запись, даже если ту удалить, и может добавить видео.</Text>
        ) : null}
        {est ? (
          <View style={{ gap: 4 }}>
            <Text variant="body">{est.items} {mediaWord(est.items)} · около {formatBytes(est.bytes)}</Text>
            {est.unavailable ? <Text variant="small">{est.unavailable} {mediaWord(est.unavailable)} без своего файла (YouTube) — без сети будут недоступны.</Text> : null}
            <Text variant="small" style={{ color: est.bytes > free ? colors.danger : colors.text3 }}>
              Свободно на телефоне: {Number.isFinite(free) ? formatBytes(free) : "—"}
              {est.bytes > free ? " — места не хватит, скачивание остановится" : ""}
            </Text>
            <Text variant="small">Файлы качаются по Wi‑Fi; мобильный интернет включается в «Скачанном».</Text>
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

export function isSubscribed(kind: SubscriptionKind, target: string) {
  return !!subscriptionOf(kind, target);
}
