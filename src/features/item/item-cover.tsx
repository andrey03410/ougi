import { sizedArtwork } from "@/lib/offline/plan";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { authHeaders } from "@/lib/api";
import { absoluteUrl } from "@/lib/config";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { localCopy } from "@/lib/offline";
import { Cover } from "@/ui/primitives";
import { artworkUrl } from "./item-model";

const youtubeSd = /^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/sddefault\.jpg$/;

/**
 * Large cover of the record: the downloaded copy, the server artwork (with the token) or the
 * YouTube still (without it); a generated cover underneath when there is none.
 */
export function ItemCover({ item, snapshotArtwork, size }: { item: ItemDto; snapshotArtwork?: string | null; size: number }) {
  const local = localCopy(item.id)?.artwork;
  const server = artworkUrl(item.sources.find(source => source.thumbnail), "cover") ?? (snapshotArtwork ? sizedArtwork(snapshotArtwork, "cover") : undefined);
  const candidates = [local, server, server && youtubeSd.test(server) ? server.replace("sddefault.jpg", "hqdefault.jpg") : undefined]
    .filter((x): x is string => !!x);
  const [failed, setFailed] = useState<string[]>([]);
  const uri = candidates.find(candidate => !failed.includes(candidate));
  const source = !uri ? null : uri.startsWith("file:") || /^https?:\/\//.test(uri) ? { uri } : { uri: absoluteUrl(uri), headers: authHeaders() };
  return (
    <Cover seed={item.title} size={size} rounded={18}>
      {source ? (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} cachePolicy="disk" recyclingKey={uri}
          onError={() => setFailed(old => [...old, uri!])}
          onLoad={event => {
            // Unavailable YouTube sizes answer with a 120-px placeholder.
            if (uri && youtubeSd.test(uri) && event.source.width > 0 && event.source.width <= 120) setFailed(old => [...old, uri]);
          }} />
      ) : null}
    </Cover>
  );
}
