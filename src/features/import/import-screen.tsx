// Port of hibiki/apps/web/src/ImportModal.tsx as a pushed screen.
// Route params: `tab` = "files" | "youtube" | "archive" (settings open the archive tab directly).
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useOnline } from "@/lib/offline";
import { Empty, Segmented } from "@/ui/primitives";
import { space } from "@/ui/theme";
import { ArchiveTab } from "./archive-tab";
import { FilesTab } from "./files-tab";
import { YoutubeNoticesButton } from "./youtube-notices";
import { YoutubeTab } from "./youtube-tab";

type Tab = "files" | "youtube" | "archive";
const tabs: { value: Tab; label: string }[] = [
  { value: "files", label: "Файлы" },
  { value: "youtube", label: "YouTube" },
  { value: "archive", label: "Архив Hibiki" },
];

export function ImportScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const online = useOnline();
  const [tab, setTab] = useState<Tab>(tabs.some(t => t.value === params.tab) ? params.tab as Tab : "files");
  const [busy, setBusy] = useState(false);
  const onBusy = useCallback((value: boolean) => setBusy(value), []);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: "Добавить в медиатеку", headerRight: () => <YoutubeNoticesButton />, gestureEnabled: !busy }} />
      {online || busy ? (
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
          <Segmented value={tab} options={tabs} onChange={value => { if (!busy) setTab(value); }} />
          {tab === "files" ? <FilesTab onBusy={onBusy} /> : tab === "youtube" ? <YoutubeTab onBusy={onBusy} /> : <ArchiveTab onBusy={onBusy} />}
        </ScrollView>
      ) : <Empty title="Нужна сеть" text="Импорт и загрузка файлов идут через сервер Hibiki. Подключитесь к интернету." />}
    </KeyboardAvoidingView>
  );
}
