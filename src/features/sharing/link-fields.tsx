import * as Clipboard from "expo-clipboard";
import { Check, Copy, Share2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Share, View } from "react-native";
import type { ShareLinkDto } from "@/lib/hibiki/contracts";
import { useCanEdit } from "@/lib/offline";
import { Button, Field, Segmented, Text } from "@/ui/primitives";
import { toast, toastError } from "@/ui/toast";
import { colors, radius, space } from "@/ui/theme";
import { Hint, SwitchRow } from "@/features/settings/ui";
import { absoluteShareUrl, formatShareExpiry, sharedCount, shareExpiry, shareLocalDate, type LinkUpdate, type ShareDuration } from "./model";

/** Copy and system share of a link: «Скопировать» of the site plus the phone's share sheet. */
export function LinkActions({ url, title, compact }: { url: string; title?: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const absolute = absoluteShareUrl(url);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await Clipboard.setStringAsync(absolute);
      setCopied(true);
      toast("Ссылка скопирована");
    } catch {
      toast("Не удалось скопировать. Выделите адрес и скопируйте вручную.", { tone: "error" });
    }
  }
  async function share() {
    try {
      await Share.share({ message: absolute, url: absolute, title: title ?? "Hibiki" }, { dialogTitle: "Поделиться ссылкой" });
    } catch (error) {
      toastError(error);
    }
  }
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      <Button label={copied ? "Скопировано" : "Скопировать"} icon={copied ? Check : Copy} compact={compact}
        kind={compact ? "subtle" : "primary"} style={{ flex: 1 }} onPress={() => void copy()} />
      <Button label="Отправить" icon={Share2} compact={compact} style={{ flex: 1 }} onPress={() => void share()} />
    </View>
  );
}

/** ShareLinkFields of the site: target, counts, address, expiry, reshare permission. */
export function ShareLinkFields({ link, patch }: { link: ShareLinkDto; patch: (settings: LinkUpdate) => Promise<void> }) {
  const canEdit = useCanEdit();
  const initial = link.expiresAt ? shareLocalDate(link.expiresAt) : { date: "", time: "" };
  const [selected, setSelected] = useState<ShareDuration>(link.expiresAt ? "custom" : "never");
  const [applied, setApplied] = useState(selected);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [pending, setPending] = useState<"expiry" | "permission">();
  const [error, setError] = useState("");
  const busy = pending !== undefined || !canEdit;

  async function apply(duration: ShareDuration) {
    const previous = applied;
    setError("");
    setPending("expiry");
    try {
      await patch({ expiresAt: shareExpiry(duration, date, time) });
      setApplied(duration);
    } catch (failure) {
      if (duration !== "custom") setSelected(previous);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(undefined);
    }
  }
  async function setPermission(allowReshare: boolean) {
    setError("");
    setPending("permission");
    try {
      await patch({ allowReshare });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(undefined);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <Text variant="bodyStrong" numberOfLines={2}>{link.title}</Text>
      {link.kind === "playlist" ? (
        <View style={{ gap: 2 }} accessibilityLiveRegion="polite">
          <Hint>{link.trackCount === null ? "Считаем записи…" : sharedCount(link.trackCount, link.totalCount)}</Hint>
          {link.missingPermissionCount ? <Hint tone="warn">Требуется разрешение автора: {link.missingPermissionCount}</Hint> : null}
          {link.unavailableCount ? <Hint tone="warn">Оригинал недоступен: {link.unavailableCount}</Hint> : null}
        </View>
      ) : null}
      {link.url ? (
        <View style={{ gap: space.sm }}>
          <View style={{ backgroundColor: colors.s2, borderRadius: radius.md, padding: space.md }}>
            <Text selectable numberOfLines={3} style={{ color: colors.text }}>{absoluteShareUrl(link.url)}</Text>
          </View>
          <LinkActions url={link.url} title={link.title} />
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Text variant="caption">СРОК ДЕЙСТВИЯ</Text>
        <Segmented value={selected} onChange={duration => {
          if (busy) return;
          setSelected(duration);
          setError("");
          if (duration !== "custom") void apply(duration);
        }} options={[{ value: "never", label: "Бессрочно" }, { value: "day", label: "1 день" }, { value: "custom", label: "Дата и время" }]} />
        {selected === "custom" ? (
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <View style={{ flex: 3 }}>
                <Field label="Дата" placeholder="ГГГГ-ММ-ДД" value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation"
                  maxLength={10} editable={!busy} />
              </View>
              <View style={{ flex: 2 }}>
                <Field label="Время" placeholder="ЧЧ:ММ" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation"
                  maxLength={5} editable={!busy} />
              </View>
            </View>
            <Button label="Применить" compact disabled={busy} onPress={() => void apply("custom")} />
          </View>
        ) : null}
        <Hint>
          {pending === "expiry" ? "Сохраняем срок…" : link.expiresAt ? `Действует до ${formatShareExpiry(link.expiresAt)}` : "Ссылка действует бессрочно"}
        </Hint>
      </View>

      <View style={{ marginHorizontal: -space.lg }}>
        <SwitchRow title="Разрешить слушать в плейлистах других пользователей" value={link.allowReshare ?? false}
          disabled={busy} onChange={value => void setPermission(value)} />
      </View>
      <Hint>
        Вошедшие в Hibiki пользователи смогут слушать {link.kind === "playlist" ? "ваши записи из этой подборки" : "эту запись"} по уже выданным и будущим ссылкам на чужие плейлисты.
        {link.kind === "playlist" ? " При изменении состава разрешение действует на записи, которые сейчас входят в подборку." : ""}
      </Hint>
      {pending === "permission" ? <Hint>Сохраняем разрешение…</Hint> : null}
      {!canEdit ? <Hint tone="warn">Нет сети — изменения недоступны</Hint> : null}
      {error ? <Hint tone="err">{error}</Hint> : null}
    </View>
  );
}
