import { useLocalSearchParams } from "expo-router";
import { SharedMedia } from "@/features/sharing/shared-media";

/** A record or playlist opened by its share link (site /share/:token, app ougi://share/:token). */
export default function SharedLinkScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const path = `/shared/${encodeURIComponent(token ?? "")}`;
  return <SharedMedia key={path} path={path} />;
}
