import { useQuery } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { ExternalLink, Upload } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useOnline } from "@/lib/offline";
import { groupColors } from "@/ui/theme";
import { keys, usePlaylistNames, useTagNames } from "@/features/settings/api";
import { SelectField, SelectSheet, type SelectOption } from "@/features/settings/select-sheet";
import { BackupExport, ShareExport, type ShareSelection } from "@/features/settings/transfer-export";
import { Group, Hint, NeedNetwork, openSite, ScrollBody, SwitchRow } from "@/features/settings/ui";
import { Button, Card, Segmented, Text } from "@/ui/primitives";
import { space } from "@/ui/theme";

const groupNames: Record<string, string> = { source: "Источник", artist: "Исполнитель", genre: "Жанр", mood: "Настроение", extra: "Дополнительно" };

/** «Перенос» of the site: backups, a friends' selection, import of a backup, the agent's access to private copies. */
export default function TransferScreen() {
  const online = useOnline();
  const preferences = useQuery({
    queryKey: keys.preferences,
    queryFn: ({ signal }) => api<{ agentPrivateBackups?: boolean }>("/settings", "GET", undefined, signal),
    enabled: online,
  });
  const privateAllowed = preferences.data ? preferences.data.agentPrivateBackups === true : undefined;
  if (!online) return <><Stack.Screen options={{ title: "Перенос" }} /><NeedNetwork /></>;
  return (
    <>
      <Stack.Screen options={{ title: "Перенос" }} />
      <ScrollBody>
        <Text variant="small">Каждая копия или подборка скачивается одним ZIP-файлом. Готовый архив появляется в «Заданиях».</Text>
        <BackupExport mode="light" privateAllowed={privateAllowed} />
        <BackupExport mode="full" privateAllowed={privateAllowed} />
        <FriendSelection />

        <Card style={{ gap: space.sm }}>
          <Text variant="heading">Импорт</Text>
          <Text variant="small">Выберите на телефоне резервную копию или подборку Hibiki.</Text>
          <Button label="Импортировать файл" icon={Upload}
            onPress={() => router.push({ pathname: "/import", params: { archive: "1" } })} />
        </Card>

        <Group title="Доступ агента" footer="Эта настройка действует для резервных копий через MCP и для копий из приложения. Сервер меняет её только из браузерной сессии сайта.">
          <SwitchRow title="Разрешить агенту экспорт и импорт копий с личными данными" value={privateAllowed ?? false}
            onChange={() => undefined} disabled />
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
            <Button label="Изменить на сайте" icon={ExternalLink} compact onPress={() => openSite("/settings?section=transfer")} />
          </View>
        </Group>
        {preferences.error ? <Hint tone="err">{preferences.error.message}</Hint> : null}
      </ScrollBody>
    </>
  );
}

function FriendSelection() {
  const [selectBy, setSelectBy] = useState<"playlist" | "tag">("playlist");
  const [id, setId] = useState("");
  const [picking, setPicking] = useState(false);
  const playlists = usePlaylistNames();
  const tags = useTagNames(selectBy === "tag");
  const options: SelectOption[] = useMemo(() => selectBy === "playlist"
    ? (playlists.data ?? []).map(p => ({ id: p.id, label: p.title }))
    : (tags.data ?? []).filter(t => !t.archived).map(t => ({
      id: t.id, label: t.name, hint: groupNames[t.group ?? "extra"], color: groupColors[(t.group ?? "extra") as keyof typeof groupColors],
    })), [selectBy, playlists.data, tags.data]);
  const chosen = options.find(o => o.id === id);
  const selection: ShareSelection | undefined = !chosen ? undefined : selectBy === "playlist" ? { playlistId: id } : { filter: { tagIds: [id] } };
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="heading">Подборка для друзей</Text>
      <Text variant="small">Карточки, аудио и видео выбранных записей. В ZIP будет плейлист для обычного проигрывателя.</Text>
      <Segmented value={selectBy} onChange={value => { setSelectBy(value); setId(""); }}
        options={[{ value: "playlist", label: "Из плейлиста" }, { value: "tag", label: "По тегу" }]} />
      <SelectField label={selectBy === "playlist" ? "Плейлист" : "Тег"} value={chosen?.label}
        placeholder={selectBy === "playlist" ? "Выберите плейлист" : "Выберите тег"} onPress={() => setPicking(true)} />
      <ShareExport key={`${selectBy}:${id}`} selection={selection} defaultTitle={chosen?.label} />
      <SelectSheet visible={picking} onClose={() => setPicking(false)} title={selectBy === "playlist" ? "Плейлист" : "Тег"}
        options={options} value={id} onSelect={setId} searchable />
    </Card>
  );
}
