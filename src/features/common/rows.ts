import { sizedArtwork } from "@/lib/offline/plan";
import type { ItemDto } from "@/lib/hibiki/contracts";
import type { OfflineItem } from "@/lib/offline";
import type { RowItem } from "./item-row";

export function rowFromItem(item: ItemDto): RowItem {
  const own = item.sources.find(s => s.provider === "local" && s.fileId);
  const youtube = item.sources.find(s => s.provider === "youtube");
  const subtitle = item.tags.filter(t => t.group === "artist").map(t => t.name).slice(0, 2).join(", ") ||
    item.tags.filter(t => t.group === "source").map(t => t.name).slice(0, 1).join("");
  return {
    id: item.id, title: item.title, subtitle, kind: item.kind, duration: item.duration,
    artwork: own ? `/api/items/${encodeURIComponent(item.id)}/artwork?size=thumb` : youtube?.thumbnail ?? null,
    quality: item.audioQuality ? { label: qualityLabel(item.audioQuality), class: item.audioQuality.class } : null,
    favorite: item.favorite, youtubeOnly: !own && !!youtube, playable: !!own,
  };
}

export function rowFromOffline(item: OfflineItem): RowItem {
  return {
    id: item.id, title: item.title, subtitle: item.artists.slice(0, 2).join(", ") || item.sourcePath.slice(-1).join(""),
    kind: item.kind, duration: item.duration,
    artwork: item.artworkPath ? sizedArtwork(item.artworkPath, "thumb") : null,
    quality: item.preferred?.quality ? { label: item.preferred.quality.label, class: item.preferred.quality.class } : null,
    favorite: item.favorite, youtubeOnly: !item.playable, playable: item.playable,
  };
}

/** Compact label like the site's QualityBadge: «FLAC 24/96», «AAC 256». */
export function qualityLabel(q: { codec?: string; format?: string; bitDepth?: number; sampleRate?: number; bitrate?: number; label?: string }): string {
  if (q.label) return q.label;
  const codec = (q.format ?? q.codec ?? "").toUpperCase();
  if (q.bitDepth && q.sampleRate) return `${codec} ${q.bitDepth}/${Math.round(q.sampleRate / 1000)}`;
  if (q.bitrate) return `${codec} ${Math.round(q.bitrate / 1000)}`;
  return codec;
}
