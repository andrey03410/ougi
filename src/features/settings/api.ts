import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useOnline } from "@/lib/offline";
import type { JobDto, PlaylistDto, TagDto } from "@/lib/hibiki/contracts";

// Shapes of the server handlers (hibiki/apps/server/src: app.ts, kaname-routes.ts, account-storage.ts).

export type Me = { user: { id: string; login: string } | null; setupRequired: boolean; kanameEnabled?: true };

export type StorageUsage = {
  mediaBytes: number;
  importBytes: number;
  exportBytes: number;
  otherBytes: number;
  temporaryBytes: number;
  limitBytes: number | null;
  sharedPoolBytes: number | null;
  otherSitesBytes: number;
  cleanable: { count: number; bytes: number };
};
export type CleanupResult = StorageUsage["cleanable"] & { failedCount: number };

export type ApiTokenRow = { id: string; name: string; kind: "agent" | "device"; createdAt: string; lastUsedAt: string | null };

export type KanameRole = "user" | "admin" | "overlord";
export type KanameAccount = {
  role: KanameRole;
  limits: { storageBytes: number | null; items: number | null };
  storage?: { poolBytes: number | null; usedBytes: number; byService: Record<string, number> };
  usage: { storageBytes: number; counts: { items: number } };
  portal: string;
};
export const roleNames: Record<KanameRole, string> = { user: "Пользователь", admin: "Администратор", overlord: "Владелец" };

export const keys = {
  me: ["hibiki", "me"] as const,
  kaname: ["hibiki", "kaname", "account"] as const,
  storage: ["hibiki", "storage"] as const,
  tokens: ["hibiki", "tokens"] as const,
  preferences: ["hibiki", "settings", "preferences"] as const,
  activeJobs: ["hibiki", "more", "active-jobs"] as const,
  playlistNames: ["hibiki", "settings", "playlist-names"] as const,
  tagNames: ["hibiki", "settings", "tag-names"] as const,
};

export function useMe() {
  const online = useOnline();
  return useQuery({ queryKey: keys.me, queryFn: ({ signal }) => api<Me>("/me", "GET", undefined, signal), enabled: online, staleTime: 5 * 60_000 });
}

/** Kaname mode is what the site's App reads from /api/me (kanameEnabled); the account then tells the role. */
export function useKaname() {
  const me = useMe();
  const kaname = me.data?.kanameEnabled === true;
  const account = useQuery({
    queryKey: keys.kaname,
    queryFn: ({ signal }) => api<KanameAccount>("/kaname/account", "GET", undefined, signal),
    enabled: kaname,
    staleTime: 5 * 60_000,
  });
  return { kaname, account, isAdmin: kaname && !!account.data && account.data.role !== "user" };
}

/** Running and queued jobs for the «Задания» badge (the site's sidebar counter). */
export function useActiveJobs() {
  const online = useOnline();
  const query = useQuery({
    queryKey: keys.activeJobs,
    queryFn: ({ signal }) => api<{ jobs: JobDto[] }>("/jobs?active=1", "GET", undefined, signal),
    enabled: online,
    refetchInterval: query => (query.state.data?.jobs.length ? 3_000 : 15_000),
    staleTime: 2_000,
  });
  return online ? query.data?.jobs.filter(job => job.state === "running" || job.state === "queued").length ?? 0 : 0;
}

export function usePlaylistNames(enabled = true) {
  const online = useOnline();
  return useQuery({
    queryKey: keys.playlistNames,
    queryFn: async ({ signal }) => (await api<{ playlists: PlaylistDto[] }>("/playlists", "GET", undefined, signal)).playlists
      .map(p => ({ id: p.id, title: p.title })),
    enabled: online && enabled,
  });
}

export function useTagNames(enabled = true) {
  const online = useOnline();
  return useQuery({
    queryKey: keys.tagNames,
    queryFn: async ({ signal }) => (await api<{ tags: TagDto[] }>("/tags", "GET", undefined, signal)).tags,
    enabled: online && enabled,
  });
}

/** Decimal units, as the site's storage and Kaname cards show them. */
export function decimalBytes(bytes: number) {
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ", "ПБ"];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${bytes.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${units[unit]}`;
}

export function archiveCount(count: number) {
  const n = Math.abs(count) % 100, last = n % 10;
  const word = n >= 11 && n <= 14 ? "архивов" : last === 1 ? "архив" : last >= 2 && last <= 4 ? "архива" : "архивов";
  return `${count.toLocaleString("ru-RU")} ${word}`;
}

export const shortDate = (value: string) => new Date(value).toLocaleDateString("ru-RU");
export const shortDateTime = (value: string) =>
  new Date(value).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
