import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, ApiError, isNetworkError } from "@/lib/api";
import type { ItemDto, TagDto } from "@/lib/hibiki/contracts";
import { useOffline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { itemFromOffline } from "./item-model";
import { TagCatalog, type TagGroup } from "./taxonomy";

export const itemKey = (id: string) => ["hibiki", "item", id] as const;
export const tagsKey = ["hibiki", "tags"] as const;
export const notesKey = ["hibiki", "notes"] as const;

const itemPath = (id: string) => `/items/${encodeURIComponent(id)}`;

/** Library data changed: every Hibiki list and card reloads. */
export function invalidateLibrary() {
  void queryClient.invalidateQueries({ queryKey: ["hibiki"] });
}

export function setItemCache(item: ItemDto) {
  queryClient.setQueryData(itemKey(item.id), item);
}

/**
 * The record from the server; without network (or on a NETWORK failure) the offline snapshot,
 * shown read-only.
 */
export function useItemRecord(id: string) {
  const online = useOffline(s => s.online);
  const snap = useOffline(s => s.snapshot[id]);
  const query = useQuery({
    queryKey: itemKey(id),
    queryFn: ({ signal }) => api<ItemDto>(itemPath(id), "GET", undefined, signal),
    retry: (count, error) => !isNetworkError(error) && !(error instanceof ApiError && error.status && error.status < 500) && count < 1,
  });
  const fallback = useMemo(() => (snap ? itemFromOffline(snap) : undefined), [snap]);
  const networkFailed = !!query.error && isNetworkError(query.error);
  const fromSnapshot = !query.data && (!online || networkFailed) && !!fallback;
  const item = query.data ?? (fromSnapshot ? fallback : undefined);
  return {
    item,
    fromSnapshot,
    loading: !item && query.isPending && online,
    error: !item ? query.error : null,
    refreshing: query.isRefetching,
    refetch: () => query.refetch(),
  };
}

/** All tags of the owner; without network the record's own tags still form a catalog. */
export function useTagCatalog(fallback: TagDto[] = []) {
  const query = useQuery({
    queryKey: tagsKey,
    queryFn: ({ signal }) => api<{ tags: TagDto[] }>("/tags", "GET", undefined, signal).then(r => r.tags),
    staleTime: 60_000,
  });
  const tags = query.data;
  const catalog = useMemo(() => new TagCatalog(tags ?? fallback), [tags, fallback]);
  return { catalog, loaded: !!tags, loading: query.isPending, error: query.error, refetch: () => query.refetch() };
}

export async function createTag(name: string, group: TagGroup): Promise<TagDto> {
  const tag = await api<TagDto>("/tags", "POST", { name: name.trim(), group });
  queryClient.setQueryData<TagDto[]>(tagsKey, old => (old ? [...old, tag] : old));
  void queryClient.invalidateQueries({ queryKey: tagsKey });
  return tag;
}

// ---------------------------------------------------------------- notes (NoteEditor.tsx)

export type NoteKind = "item" | "source" | "playlist" | "tag";
export type NotesIndex = Record<NoteKind, Record<string, string>>;

export function noteFor(notes: NotesIndex | undefined, kind: NoteKind, id: string) {
  const entries = notes?.[kind];
  return entries && Object.hasOwn(entries, id) ? entries[id] : undefined;
}

export function useNotes(enabled = true) {
  return useQuery({
    queryKey: notesKey,
    queryFn: ({ signal }) => api<NotesIndex>("/notes", "GET", undefined, signal),
    enabled,
    retry: false,
  });
}

export async function saveNote(kind: NoteKind, id: string, text: string) {
  const saved = await api<{ text: string | null }>(`/notes/${kind}/${encodeURIComponent(id)}`, "PUT", { text });
  queryClient.setQueryData<NotesIndex>(notesKey, old => {
    if (!old) return old;
    if (saved.text !== null) return { ...old, [kind]: { ...old[kind], [id]: saved.text } };
    const next = { ...old[kind] };
    delete next[id];
    return { ...old, [kind]: next };
  });
  return saved;
}

// ---------------------------------------------------------------- listening history of the record

export type ItemHistorySummary = {
  launches: number; completed: number; partial: number; skipped: number; errors: number; listened: number; seeks: number;
  fromPlaylist: number; direct: number; manual: number; advance: number; repeat: number;
  lastStartedAt: string | null; lastCompletedAt: string | null;
};

export function useItemHistory(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["hibiki", "history", "item", id],
    queryFn: ({ signal }) => api<{ summary: ItemHistorySummary; journalUrl: string }>(`/history/items/${encodeURIComponent(id)}`, "GET", undefined, signal),
    enabled,
    retry: false,
  });
}
