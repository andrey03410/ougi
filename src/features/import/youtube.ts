// YouTube playlist sync client: shapes of hibiki/apps/server/src/youtube-sync.ts.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api } from "@/lib/api";
import type { PlaylistDto } from "@/lib/hibiki/contracts";
import { useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";

export type YoutubeSyncMode = "auto" | "review" | "manual";
export type YoutubeLocalEdit =
  | { type: "add"; itemId: string }
  | { type: "remove"; itemId: string }
  | { type: "hide"; externalId: string }
  | { type: "show"; externalId: string }
  | { type: "tag"; tagId: string | null };

type ReportEntry = { externalId: string; title: string };
export interface YoutubeSyncReport {
  id: string;
  checkedAt: string;
  added: Array<ReportEntry & { to: number }>;
  removed: Array<ReportEntry & { from: number }>;
  moved: Array<ReportEntry & { from: number; to: number }>;
}
export interface YoutubeLinkDto {
  url: string;
  mode: YoutubeSyncMode;
  snapshot: { externalId: string; itemId: string; title: string }[];
  additions: string[];
  hidden: string[];
  tagId: string | null;
  preview: YoutubeSyncReport | null;
  report: YoutubeSyncReport | null;
  lastCheckedAt: string | null;
  lastAppliedAt: string | null;
  error: string | null;
}
export interface YoutubeNoticeDto {
  id: string;
  playlistId: string;
  playlistTitle: string;
  kind: "applied" | "preview";
  report: YoutubeSyncReport;
  createdAt: string;
  readAt: string | null;
}

export const modeLabels: Record<YoutubeSyncMode, string> = {
  auto: "Обновлять автоматически",
  review: "Проверять автоматически, применять вручную",
  manual: "Только вручную",
};
export const POLL_INTERVAL = 30_000;
export const dateTime = (value: string) =>
  new Date(value).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export const youtubeKeys = {
  notices: ["hibiki", "youtube-sync", "notices"] as const,
  preference: ["hibiki", "youtube-sync", "preference"] as const,
  link: (playlistId: string) => ["hibiki", "youtube-sync", "link", playlistId] as const,
};

/** Every view of sync state re-reads after a change (the site's `hibiki:youtube-sync-changed` event). */
export function syncChanged() {
  return queryClient.invalidateQueries({ queryKey: ["hibiki", "youtube-sync"] });
}

export function createLinkedPlaylist(url: string) {
  return api<PlaylistDto>("/youtube-sync/playlists", "POST", { url });
}

/** Notices polled every 30 s; newly applied ones refresh the library like the site does. */
export function useYoutubeNotices() {
  const online = useOnline();
  const query = useQuery({
    queryKey: youtubeKeys.notices,
    queryFn: ({ signal }) => api<{ notices: YoutubeNoticeDto[] }>("/youtube-sync/notices", "GET", undefined, signal).then(r => r.notices),
    enabled: online,
    refetchInterval: POLL_INTERVAL,
  });
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const applied = (query.data ?? []).filter(n => !n.readAt && n.kind === "applied" && !seen.current.has(n.id));
    if (!applied.length) return;
    for (const notice of applied) seen.current.add(notice.id);
    void queryClient.invalidateQueries({ queryKey: ["hibiki"], predicate: q => q.queryKey[1] !== "youtube-sync" });
  }, [query.data]);
  return query;
}

export function useYoutubeUnread(): number {
  const { data } = useYoutubeNotices();
  return (data ?? []).filter(n => !n.readAt).length;
}

export async function markNoticeRead(notice: YoutubeNoticeDto) {
  if (notice.readAt) return;
  await api(`/youtube-sync/notices/${encodeURIComponent(notice.id)}/read`, "PATCH", {});
  await syncChanged();
}
