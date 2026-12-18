// Server calls of the playlist screens (shapes from hibiki/apps/server/src/app.ts, library-pages.ts, sharing-routes.ts).
import { useQuery } from "@tanstack/react-query";
import { api, ApiError, isNetworkError } from "@/lib/api";
import type {
  ItemDto, LibraryCardOverviewDto, PlaylistDefinition, PlaylistDetailDto, PlaylistDto, PlaylistPlaybackDto,
  PlaylistSummaryDto, ResolvedPlaylist, SavedSharedPlaylistDto, TagDto,
} from "@/lib/hibiki/contracts";
import { queryClient } from "@/lib/query";
import { useOffline } from "@/lib/offline";
import { summaryOf, withAddedItems, withOrder, withoutItems } from "./model";

const enc = encodeURIComponent;
export const keys = {
  catalog: ["hibiki", "playlists", "catalog"] as const,
  saved: ["hibiki", "playlists", "saved"] as const,
  detail: (id: string) => ["hibiki", "playlists", "detail", id] as const,
  notes: ["hibiki", "notes"] as const,
};

/** Routes the site guards with a browser session answer 403 to a Bearer token; the screens then use the token routes. */
export function isBrowserOnly(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && /browser/.test(error.code);
}

/** Network failure: the screens fall back to the offline snapshot. */
export function isOfflineError(error: unknown): boolean {
  return isNetworkError(error) || !useOffline.getState().online;
}

// ---------------------------------------------------------------- catalog

export type Catalog = { playlists: PlaylistSummaryDto[]; tags: TagDto[]; revision: string };

export async function fetchCatalog(): Promise<Catalog> {
  try {
    const overview = await api<LibraryCardOverviewDto | undefined>("/library/overview?playlists=summary");
    if (overview) return { playlists: overview.playlists, tags: overview.tags, revision: overview.revision };
  } catch (error) {
    if (!isBrowserOnly(error)) throw error;
  }
  const [{ playlists }, { tags }] = await Promise.all([
    api<{ playlists: PlaylistDto[] }>("/playlists"),
    api<{ tags: TagDto[] }>("/tags"),
  ]);
  const ids = useOffline.getState().playlistIds;
  return { playlists: playlists.map(p => summaryOf(p, ids[p.id]?.length ?? null)), tags, revision: "" };
}

export function useCatalog() {
  return useQuery({ queryKey: keys.catalog, queryFn: fetchCatalog, staleTime: 15_000 });
}

export function useSavedShared() {
  return useQuery({
    queryKey: keys.saved,
    queryFn: () => api<{ playlists: SavedSharedPlaylistDto[] }>("/shared-playlists").then(r => r.playlists),
    staleTime: 30_000,
  });
}

// ---------------------------------------------------------------- notes

export type NotesIndex = Record<"item" | "source" | "playlist" | "tag", Record<string, string>>;

export function useNotes(enabled = true) {
  return useQuery({
    queryKey: keys.notes, enabled, staleTime: 60_000, retry: false,
    queryFn: () => api<NotesIndex>("/notes"),
  });
}

export async function saveNote(kind: keyof NotesIndex, id: string, text: string) {
  await api(`/notes/${kind}/${enc(id)}`, "PUT", { text: text.trim() ? text : null });
  await queryClient.invalidateQueries({ queryKey: keys.notes });
}

// ---------------------------------------------------------------- one playlist

export type Detail = {
  playlist: PlaylistDto;
  /** Full playback order. */
  ids: string[];
  /** Loaded records, in order, a prefix of `ids`. */
  items: ItemDto[];
  reasons: Record<string, string[]>;
  total: number;
  duration: number;
  excludedCount: number;
  /** Excluded records when the token route returned them inline. */
  excluded?: ResolvedPlaylist["excluded"];
  cover?: string;
  changeToken?: string;
  validUntil?: number | null;
  /** Server time when the composition changes by history rules. */
  refreshIn?: number | null;
  usesHistory?: boolean;
};

export async function fetchDetail(id: string, limit = 50, signal?: AbortSignal): Promise<Detail> {
  try {
    const d = await api<PlaylistDetailDto>(`/playlists/${enc(id)}/detail?limit=${limit}`, "GET", undefined, signal);
    return {
      playlist: d.playlist, ids: d.ids, items: d.resolved.items, reasons: d.resolved.reasons, total: d.resolved.total,
      duration: d.resolved.duration, excludedCount: d.excludedCount, cover: d.cover?.url, changeToken: d.changeToken,
      validUntil: d.validUntil, refreshIn: d.validUntil === null ? null : d.validUntil - d.serverNow, usesHistory: d.usesHistory,
    };
  } catch (error) {
    if (!isBrowserOnly(error)) throw error;
  }
  // Bearer route: full resolution in one answer.
  const [playlist, resolved] = await Promise.all([
    fetchPlaylist(id),
    api<ResolvedPlaylist>(`/playlists/${enc(id)}/resolve`, "GET", undefined, signal),
  ]);
  return {
    playlist, ids: resolved.items.map(i => i.id), items: resolved.items, reasons: resolved.reasons, total: resolved.total,
    duration: resolved.duration, excludedCount: resolved.excluded.length, excluded: resolved.excluded,
  };
}

/** Next records of the detail page; null when the composition changed and the page must reload. */
export async function fetchRows(id: string, detail: Detail): Promise<ItemDto[] | null> {
  const offset = detail.items.length;
  const want = detail.ids.slice(offset, offset + 100);
  try {
    const { items } = detail.changeToken
      ? await api<{ items: ItemDto[] }>(`/playlists/${enc(id)}/rows`, "POST", { offset, changeToken: detail.changeToken, validUntil: detail.validUntil ?? null })
      : { items: await fetchItems(want) };
    if (items.length !== want.length || items.some((item, i) => item.id !== want[i])) return null;
    return items;
  } catch (error) {
    if (error instanceof ApiError && error.code === "playlist_changed") return null;
    throw error;
  }
}

export async function fetchExclusions(id: string, offset: number) {
  return api<{ total: number; entries: ResolvedPlaylist["excluded"] }>(`/playlists/${enc(id)}/exclusions?offset=${offset}`);
}

export async function fetchPlaylist(id: string): Promise<PlaylistDto> {
  try {
    return await api<PlaylistDto>(`/playlists/${enc(id)}`);
  } catch (error) {
    if (!isBrowserOnly(error)) throw error;
  }
  const { playlists } = await api<{ playlists: PlaylistDto[] }>("/playlists");
  const found = playlists.find(p => p.id === id);
  if (!found) throw new ApiError("not_found", "Плейлист не найден", 404);
  return found;
}

/** Records by id, 100 per request (POST /library/items), in the asked order; missing ones are skipped. */
export async function fetchItems(ids: string[]): Promise<ItemDto[]> {
  const byId = new Map<string, ItemDto>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const page = await api<{ items: ItemDto[] }>("/library/items", "POST", { ids: ids.slice(offset, offset + 100), verifyShared: true });
    for (const item of page.items) byId.set(item.id, item);
  }
  return ids.flatMap(id => byId.get(id) ?? []);
}

/** Playback order of a playlist: GET /playlists/:id/playback, or the resolution for Bearer tokens. */
export async function fetchPlayback(id: string): Promise<PlaylistPlaybackDto> {
  try {
    return await api<PlaylistPlaybackDto>(`/playlists/${enc(id)}/playback`);
  } catch (error) {
    if (!isBrowserOnly(error)) throw error;
  }
  const resolved = await api<ResolvedPlaylist>(`/playlists/${enc(id)}/resolve`);
  return { ids: resolved.items.map(i => i.id), items: resolved.items };
}

// ---------------------------------------------------------------- changes

export type PlaylistInput = { title: string; description: string; definition: PlaylistDefinition };

export async function savePlaylist(input: PlaylistInput, id?: string): Promise<PlaylistDto> {
  const saved = await api<PlaylistDto>(id ? `/playlists/${enc(id)}` : "/playlists", id ? "PATCH" : "POST", input);
  await invalidate();
  return saved;
}

export async function deletePlaylist(id: string) {
  await api(`/playlists/${enc(id)}`, "DELETE");
  await invalidate();
}

async function patchDefinition(id: string, change: (p: PlaylistDto) => PlaylistDefinition) {
  const playlist = await fetchPlaylist(id);
  return savePlaylist({ title: playlist.title, description: playlist.description, definition: change(playlist) }, id);
}

export async function addToPlaylist(id: string, ids: string[]): Promise<number> {
  let added = 0;
  await patchDefinition(id, p => {
    const next = withAddedItems(p.definition, ids);
    added = next.added;
    return next.definition;
  });
  return added;
}

export async function removeFromPlaylist(id: string, ids: string[]) {
  await patchDefinition(id, p => withoutItems(p.definition, ids));
}

export async function reorderPlaylist(id: string, order: string[]) {
  await patchDefinition(id, p => withOrder(p.definition, order));
}

export async function createManual(title: string, ids: string[]) {
  return savePlaylist({ title, description: "", definition: { version: 1, rule: { type: "items", ids }, sort: "source" } });
}

export function invalidate() {
  return queryClient.invalidateQueries({ queryKey: ["hibiki"] });
}

// ---------------------------------------------------------------- editor

export type Preview = {
  items: Pick<ItemDto, "id" | "title" | "kind">[];
  reasons: Record<string, string[]>;
  excluded: ResolvedPlaylist["excluded"];
  total: number;
  duration: number;
  hasHistoryRules?: boolean;
};

export async function fetchPreview(definition: PlaylistDefinition, playlistId: string | undefined, signal?: AbortSignal): Promise<Preview> {
  try {
    return await api<Preview>("/playlists/preview", "POST", { definition, playlistId, cards: true }, signal);
  } catch (error) {
    if (!isBrowserOnly(error)) throw error;
  }
  return api<Preview>("/playlists/preview", "POST", { definition, playlistId }, signal);
}

export type HistoryPreference = { enabled: boolean; resetAt: string | null };

export function useHistoryPreference(enabled: boolean) {
  return useQuery({
    queryKey: ["hibiki", "history", "preference"], enabled, retry: false, staleTime: 60_000,
    queryFn: () => api<HistoryPreference>("/history/preference"),
  });
}

export type PickerItem = Pick<ItemDto, "id" | "title" | "kind" | "duration">;

/** Record search for the rule picker (site: useItemSearch); offline or for Bearer — the snapshot. */
export async function searchItems(query: string, cursor: string | undefined, signal?: AbortSignal): Promise<{ items: PickerItem[]; nextCursor: string | null }> {
  try {
    return await api("/library/page", "POST", { filters: { query }, picker: true, cursor }, signal);
  } catch (error) {
    if (!isBrowserOnly(error) && !isOfflineError(error)) throw error;
  }
  const { snapshot, snapshotOrder } = useOffline.getState();
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const start = Number(cursor ?? 0);
  const matches = snapshotOrder.map(id => snapshot[id]!).filter(item => item && words.every(w =>
    [item.title, ...item.artists, ...item.sourcePath].join(" ").toLocaleLowerCase().includes(w)));
  const page = matches.slice(start, start + 100);
  return {
    items: page.map(i => ({ id: i.id, title: i.title, kind: i.kind, duration: i.duration })),
    nextCursor: start + 100 < matches.length ? String(start + 100) : null,
  };
}

/** Titles of chosen records (site: useItemNames); the snapshot answers first. */
export async function itemNames(ids: string[]): Promise<{ id: string; title: string }[]> {
  const { snapshot } = useOffline.getState();
  const missing = ids.filter(id => !snapshot[id]);
  const found = new Map<string, string>();
  for (const id of ids) if (snapshot[id]) found.set(id, snapshot[id]!.title);
  for (let offset = 0; offset < missing.length; offset += 100) {
    try {
      const page = await api<{ items: { id: string; title: string }[] }>("/library/items", "POST", { ids: missing.slice(offset, offset + 100), picker: true });
      for (const item of page.items) found.set(item.id, item.title);
    } catch (error) {
      if (!isBrowserOnly(error) && !isOfflineError(error)) throw error;
      break;
    }
  }
  return ids.map(id => ({ id, title: found.get(id) ?? "Запись" }));
}

// ---------------------------------------------------------------- share export («Скачать для друзей»)

export type ExportEstimate = { items: number; bytes: number; skipped?: { itemId: string; title?: string; reason: string }[] };

export function estimateShareExport(playlistId: string) {
  return api<ExportEstimate>("/exports/estimate", "POST", { mode: "share", playlistId });
}

export function createShareExport(playlistId: string, title: string) {
  return api("/jobs", "POST", { kind: "export", input: { mode: "share", playlistId, ...(title.trim() ? { title: title.trim() } : {}) } });
}
