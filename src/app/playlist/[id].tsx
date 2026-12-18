import { useLocalSearchParams } from "expo-router";
import { PlaylistDetailScreen } from "@/features/playlists/detail";

export default function PlaylistRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PlaylistDetailScreen key={id} id={id} />;
}
