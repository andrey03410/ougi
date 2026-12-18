import { useLocalSearchParams } from "expo-router";
import { PlaylistEditorScreen } from "@/features/playlists/editor";

/** New playlist, editing (`id`) or a manual copy of another playlist (`copyOf`). */
export default function PlaylistEditRoute() {
  const { id, copyOf } = useLocalSearchParams<{ id?: string; copyOf?: string }>();
  return <PlaylistEditorScreen key={`${id ?? ""}:${copyOf ?? ""}`} id={id || undefined} copyOf={copyOf || undefined} />;
}
