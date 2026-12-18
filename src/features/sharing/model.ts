import { api, ApiError } from "@/lib/api";
import { getServer } from "@/lib/config";
import type { ItemDto, ShareKind, ShareLinkDto, ShareStatus, SourceDto } from "@/lib/hibiki/contracts";
import type { PlayEntry } from "@/lib/player";
import { mediaWord } from "@/lib/format";
import type { RowItem } from "@/features/common/item-row";
import { qualityLabel } from "@/features/common/rows";

// Port of hibiki/apps/web/src/sharing-model.ts plus the app's playback adapters for shared records.

export const shareStatusLabel: Record<ShareStatus, string> = {
  active: "Действует",
  expired: "Срок истёк",
  revoked: "Отозвана",
  unavailable: "Доступ закрыт",
};

export const sharingKeys = {
  links: ["hibiki", "share-links"] as const,
  saved: ["hibiki", "shared-playlists"] as const,
  view: (path: string) => ["hibiki", "shared-view", path] as const,
};

export function isClosedShare(error: unknown) {
  return error instanceof ApiError && (error.status === 404 || error.status === 410);
}

export function issueShare(kind: ShareKind, targetId: string) {
  return api<ShareLinkDto>("/share-links", "POST", { kind, targetId, expiresAt: null });
}

export type LinkUpdate = { expiresAt: string | null } | { allowReshare: boolean };

export function updateShareLink(id: string, settings: LinkUpdate) {
  return api<ShareLinkDto>(`/share-links/${encodeURIComponent(id)}`, "PATCH", settings);
}

/** Links are site addresses, as the web builds them from location.origin. */
export function absoluteShareUrl(url: string) {
  return /^https?:\/\//.test(url) ? url : `${getServer()}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** Token of a pasted site link (https://host/share/<token>) or of a bare token. */
export function shareTokenFrom(text: string): string | null {
  const match = text.trim().match(/(?:^|\/share\/)([A-Za-z0-9_-]{43})(?:[/?#].*)?$/);
  return match ? match[1]! : null;
}

export function orderedSharedItems(view: { items: ItemDto[]; positions?: (string | null)[] }, snapshot?: (string | null)[]) {
  const available = new Map(view.items.map(item => [item.id, item]));
  const liveOrder = view.positions ?? view.items.map(item => item.id);
  const allowed = new Set(liveOrder);
  return (snapshot ?? liveOrder).map(id => id !== null && allowed.has(id) ? available.get(id) ?? null : null);
}

export function sharedCount(trackCount: number, totalCount?: number | null) {
  return totalCount == null ? `${trackCount} ${mediaWord(trackCount)}` : `Доступно по ссылке — ${trackCount} из ${totalCount}`;
}

const expiryFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });
export function formatShareExpiry(expiresAt: string | null) {
  return expiresAt === null ? "Бессрочно" : expiryFormat.format(new Date(expiresAt));
}

const pad = (value: number) => String(value).padStart(2, "0");
export function shareLocalDate(expiresAt: string) {
  const date = new Date(expiresAt);
  return { date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, time: `${pad(date.getHours())}:${pad(date.getMinutes())}` };
}

export type ShareDuration = "never" | "day" | "custom";

/** Expiry for the API; `date` ГГГГ-ММ-ДД and `time` ЧЧ:ММ are local time (the site's datetime-local). */
export function shareExpiry(duration: ShareDuration, date: string, time: string, now = Date.now()) {
  if (duration === "never") return null;
  if (duration === "day") return new Date(now + 24 * 60 * 60 * 1000).toISOString();
  const d = date.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/), t = time.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!d || !t) throw new Error("Укажите дату и время окончания");
  const value = new Date(+d[1]!, +d[2]! - 1, +d[3]!, +t[1]!, +t[2]!);
  if (value.getMonth() !== +d[2]! - 1 || value.getDate() !== +d[3]! || +t[1]! > 23 || +t[2]! > 59)
    throw new Error("Укажите дату и время окончания");
  if (value.getTime() <= now) throw new Error("Укажите время в будущем");
  return value.toISOString();
}

// ------------------------------------------------------------ shared records in the app's player and lists

function ownSource(item: ItemDto): SourceDto | undefined {
  const locals = item.sources.filter(s => s.provider === "local" && s.streamUrl && s.status !== "unavailable");
  return locals.find(s => s.id === item.preferredSourceId) ?? locals[0];
}

/** Why a shared record cannot be heard; undefined when it can (the site's soundUnavailableReason, simplified). */
export function sharedUnavailableReason(item: ItemDto): string | undefined {
  const own = ownSource(item);
  if (own && own.hasAudio !== false) return;
  if (item.sources.some(s => s.provider === "youtube" && s.externalId)) return;
  if (own?.hasAudio === false) return "В видео нет звуковой дорожки";
  return "Источник звука недоступен";
}

/**
 * Shared records have no fileId: their files live under /api/shared/... (streamUrl), which entryFromItem
 * of the player does not read. This builds the queue entry from those addresses.
 */
export function entryFromShared(item: ItemDto): PlayEntry {
  const own = ownSource(item);
  const youtube = item.sources.find(s => s.provider === "youtube" && s.externalId);
  const video = own?.mime?.startsWith("video/") ? own.streamUrl ?? null : item.visual?.streamUrl ?? null;
  return {
    id: item.id, title: item.title, subtitle: item.shared ? `Поделился ${item.shared.sharedBy}` : "", kind: item.kind,
    duration: item.duration, artwork: own?.thumbnail ?? youtube?.thumbnail ?? null,
    audioUrl: own && own.hasAudio !== false ? own.audioStreamUrl ?? own.streamUrl ?? null : null,
    videoUrl: video, youtubeId: !own && youtube?.externalId ? youtube.externalId : null,
  };
}

export function rowFromShared(item: ItemDto, sharedBy: string): RowItem {
  const own = ownSource(item);
  const youtube = item.sources.find(s => s.provider === "youtube");
  return {
    id: item.id, title: item.title, subtitle: item.shared?.sharedBy ?? sharedBy, kind: item.kind, duration: item.duration,
    artwork: own?.thumbnail ?? youtube?.thumbnail ?? null,
    quality: item.audioQuality ? { label: qualityLabel(item.audioQuality), class: item.audioQuality.class } : null,
    youtubeOnly: !own && !!youtube, playable: !!own,
  };
}
