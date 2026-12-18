import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Link2 } from "lucide-react-native";
import { View } from "react-native";
import { api } from "@/lib/api";
import type { SavedSharedPlaylistDto } from "@/lib/hibiki/contracts";
import { useOnline } from "@/lib/offline";
import { Row } from "@/ui/primitives";
import { alpha, colors, radius } from "@/ui/theme";
import { sharedCount, sharingKeys } from "./model";

/** Saved shared playlists of the account (the site shows them among playlists): GET /api/shared-playlists. */
export function useSavedSharedPlaylists() {
  const online = useOnline();
  const query = useQuery({
    queryKey: sharingKeys.saved,
    queryFn: async ({ signal }) => (await api<{ playlists: SavedSharedPlaylistDto[] }>("/shared-playlists", "GET", undefined, signal)).playlists,
    enabled: online,
  });
  return { playlists: query.data ?? [], query };
}

export function savedStatus(playlist: SavedSharedPlaylistDto) {
  return playlist.status !== "active" ? "Доступ закрыт" : playlist.trackCount === null
    ? "Обновляется автоматически" : sharedCount(playlist.trackCount, playlist.totalCount);
}

/** A saved shared playlist row; opens /shared-playlists/[id]. */
export function SavedSharedPlaylistRow({ playlist }: { playlist: SavedSharedPlaylistDto }) {
  return (
    <Row
      title={playlist.title}
      subtitle={`Поделился ${playlist.sharedBy} · ${savedStatus(playlist)}`}
      dimmed={playlist.status !== "active"}
      left={
        <View style={{ width: 44, height: 44, borderRadius: radius.sm, backgroundColor: alpha(colors.accent, 0.14), alignItems: "center", justifyContent: "center" }}>
          <Link2 size={20} color={colors.accent} />
        </View>
      }
      onPress={() => router.push({ pathname: "/shared-playlists/[id]", params: { id: playlist.id } })}
    />
  );
}
