import { router, Stack } from "expo-router";
import { ArrowRight, Link2 } from "lucide-react-native";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useOnline } from "@/lib/offline";
import { ErrorState, LoadingRows, NeedNetwork } from "@/features/settings/ui";
import { shareTokenFrom } from "@/features/sharing/model";
import { SavedSharedPlaylistRow, useSavedSharedPlaylists } from "@/features/sharing/saved";
import { LinkSettingsSheet, ShareLinkRow, useShareLinks } from "@/features/sharing/share-manager";
import { Empty, Field, IconButton, Segmented, Text } from "@/ui/primitives";
import { colors, space } from "@/ui/theme";

/** The site's ShareManager (/share-links) plus saved shared playlists and opening a pasted link. */
export default function SharingScreen() {
  const online = useOnline();
  const [tab, setTab] = useState<"links" | "saved">("links");
  const links = useShareLinks();
  const saved = useSavedSharedPlaylists();
  const [editingId, setEditingId] = useState<string>();
  const editing = links.data?.find(link => link.id === editingId && link.status === "active");
  const [pasted, setPasted] = useState("");
  const token = shareTokenFrom(pasted);

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <Field label="Открыть ссылку" placeholder="https://…/share/…" value={pasted} onChangeText={setPasted}
              autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go"
              onSubmitEditing={() => token && router.push({ pathname: "/share/[token]", params: { token } })} />
          </View>
          <IconButton icon={ArrowRight} label="Открыть" disabled={!token}
            onPress={() => token && router.push({ pathname: "/share/[token]", params: { token } })} />
        </View>
        {pasted.trim() && !token ? <Text variant="small" style={{ color: colors.warn }}>Это не ссылка Hibiki вида …/share/…</Text> : null}
      </View>
      <Segmented value={tab} onChange={setTab} options={[{ value: "links", label: "Мои ссылки" }, { value: "saved", label: "Сохранённые плейлисты" }]} />
      {tab === "links" ? <Text variant="small">Записи и плейлисты, которыми вы поделились: срок, доступ и отзыв.</Text>
        : <Text variant="small">Чужие плейлисты, добавленные по ссылке. Их состав обновляется автоматически.</Text>}
    </View>
  );

  const query = tab === "links" ? links : saved.query;
  return (
    <>
      <Stack.Screen options={{ title: "Ссылки и доступ" }} />
      {!online && !query.data ? <View style={{ flex: 1, padding: space.lg }}><NeedNetwork /></View> : (
        <FlatList<{ id: string }>
          data={(tab === "links" ? links.data ?? [] : saved.playlists) as { id: string }[]}
          keyExtractor={row => row.id}
          contentContainerStyle={{ padding: space.lg, gap: tab === "links" ? space.md : 0, paddingBottom: space.xxl * 2 }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={header}
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { if (online) void query.refetch(); }}
            tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.pop} />}
          renderItem={({ item }) => tab === "links"
            ? <ShareLinkRow link={links.data!.find(l => l.id === item.id)!} onSettings={() => setEditingId(item.id)} />
            : <SavedSharedPlaylistRow playlist={saved.playlists.find(p => p.id === item.id)!} />}
          ListEmptyComponent={query.isLoading ? <LoadingRows count={4} height={96} />
            : query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            : tab === "links" ? (
              <View style={{ alignItems: "center", paddingTop: space.xl }}>
                <Link2 size={29} color={colors.text3} />
                <Empty title="Здесь будут ваши ссылки" text="Нажмите «Поделиться» у записи или плейлиста." />
              </View>
            ) : <Empty title="Нет сохранённых плейлистов" text="Откройте чужую ссылку на плейлист и нажмите «Добавить в медиатеку»." />}
        />
      )}
      <LinkSettingsSheet link={editing} onClose={() => setEditingId(undefined)} />
    </>
  );
}
