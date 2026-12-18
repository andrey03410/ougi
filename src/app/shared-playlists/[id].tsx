import { useLocalSearchParams } from "expo-router";
import { SharedMedia } from "@/features/sharing/shared-media";

/** A shared playlist saved to the account (site /shared-playlists/:id). */
export default function SavedSharedPlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/shared-playlists/${encodeURIComponent(id ?? "")}`;
  return <SharedMedia key={path} path={path} saved />;
}
