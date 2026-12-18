// «YouTube» tab of the site's ImportModal with YoutubeLinkImport (linked playlist).
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { ArrowUpRight, ClipboardPaste, Link2, MonitorPlay } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { useCanEdit } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { Button, Card, IconButton, Text } from "@/ui/primitives";
import { toast } from "@/ui/toast";
import { colors, fonts, radius, space } from "@/ui/theme";
import { createLinkedPlaylist, syncChanged } from "./youtube";

export function YoutubeTab({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const canEdit = useCanEdit();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"" | "import" | "link">("");
  const [error, setError] = useState("");

  function change(value: string) {
    setUrl(value);
    setError("");
  }
  async function paste() {
    const text = (await Clipboard.getStringAsync()).trim();
    if (text) change(text);
  }
  async function run(kind: "import" | "link") {
    setBusy(kind);
    onBusy(true);
    setError("");
    try {
      if (kind === "import") {
        await api("/jobs", "POST", { kind: "youtube-import", input: { url: url.trim() } });
        toast("Импорт YouTube начат. Прогресс — в заданиях.");
        void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
        router.replace("/jobs");
      } else {
        const playlist = await createLinkedPlaylist(url.trim());
        await queryClient.invalidateQueries({ queryKey: ["hibiki"] });
        void syncChanged();
        router.replace({ pathname: "/playlist/[id]", params: { id: playlist.id } });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
      onBusy(false);
    }
  }

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 6 }}>
        <Text variant="caption">ССЫЛКА НА ВИДЕО ИЛИ ПЛЕЙЛИСТ</Text>
        <View style={styles.input}>
          <Link2 size={17} color={colors.text3} />
          <TextInput value={url} onChangeText={change} placeholder="https://www.youtube.com/watch?v=…"
            placeholderTextColor={colors.text4} selectionColor={colors.accent} style={styles.text}
            keyboardType="url" autoCapitalize="none" autoCorrect={false} inputMode="url" returnKeyType="go"
            onSubmitEditing={() => { if (url.trim() && canEdit && !busy) void run("import"); }} />
          <IconButton icon={ClipboardPaste} size={18} label="Вставить ссылку" onPress={() => void paste()} />
        </View>
      </View>
      <Card style={{ flexDirection: "row", gap: space.md, alignItems: "flex-start" }}>
        <MonitorPlay size={21} color={colors.accent} />
        <Text variant="small" style={{ flex: 1 }}>
          Каждое видео появится отдельной записью. Импорт сохраняет ссылки и названия. Скачивание можно запустить отдельно в меню записи.
        </Text>
      </Card>
      {error ? <Text variant="small" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text> : null}
      <Button label="Импортировать" icon={ArrowUpRight} kind="primary" busy={busy === "import"}
        disabled={!url.trim() || !canEdit || !!busy} onPress={() => void run("import")} />
      <Button label={busy === "link" ? "Получаем состав…" : "Создать связанный плейлист"} busy={busy === "link"}
        disabled={!url.trim() || !canEdit || !!busy} onPress={() => void run("link")} />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { flexDirection: "row", alignItems: "center", gap: space.sm, backgroundColor: colors.s2, borderRadius: radius.md,
    paddingLeft: space.md, minHeight: 44 },
  text: { flex: 1, minHeight: 44, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
});
