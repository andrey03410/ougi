import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, isNetworkError } from "@/lib/api";
import type { LibraryCardOverviewDto, TagDto, TagGroup, TagInput } from "@/lib/hibiki/contracts";
import { useOffline, useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import type { NotesIndex } from "./tag-directory";

export const tagKeys = {
  tags: ["hibiki", "tag-directory", "tags"] as const,
  counts: ["hibiki", "tag-directory", "counts"] as const,
  notes: ["hibiki", "notes"] as const,
};

function useSnapshotTags() {
  const snapshot = useOffline(s => s.snapshot);
  return useMemo(() => {
    const tags = new Map<string, TagDto>();
    const counts: Record<string, number> = {};
    for (const item of Object.values(snapshot)) {
      for (const tag of item.tags) {
        counts[tag.id] = (counts[tag.id] ?? 0) + 1;
        if (!tags.has(tag.id))
          tags.set(tag.id, { id: tag.id, name: tag.name, color: "", group: tag.group as TagGroup, parentIds: tag.parentIds });
      }
    }
    return { tags: [...tags.values()], counts };
  }, [snapshot]);
}

/** The owner's tags (GET /api/tags), shared cache with the directory. */
export function useTagList(enabled = true) {
  return useQuery({
    queryKey: tagKeys.tags,
    queryFn: ({ signal }) => api<{ tags: TagDto[] }>("/tags", "GET", undefined, signal).then(r => r.tags),
    enabled,
  });
}

/**
 * Tags, record counts and notes of the directory. Without network (or when the
 * server is unreachable) the offline snapshot supplies a read-only directory.
 */
export function useTagDirectory() {
  const tags = useTagList();
  const counts = useQuery({
    queryKey: tagKeys.counts,
    queryFn: ({ signal }) => api<LibraryCardOverviewDto>("/library/overview?playlists=summary", "GET", undefined, signal)
      .then(r => r.tagCounts),
  });
  const notes = useQuery({
    queryKey: tagKeys.notes,
    queryFn: ({ signal }) => api<NotesIndex>("/notes", "GET", undefined, signal),
  });
  const snapshot = useSnapshotTags();
  const online = useOnline();
  // Offline the query is paused (offlineFirst), so the snapshot takes over at once.
  const fromSnapshot = !tags.data && (!online || (tags.isError && isNetworkError(tags.error)));
  return {
    tags: tags.data ?? (fromSnapshot ? snapshot.tags : undefined),
    counts: counts.data ?? snapshot.counts,
    notes: notes.data,
    fromSnapshot,
    loading: tags.isPending && !fromSnapshot,
    error: tags.isError && !fromSnapshot ? tags.error : null,
    refreshing: tags.isRefetching,
    refetch: () => Promise.all([tags.refetch(), counts.refetch(), notes.refetch()]),
  };
}

function changed() {
  return queryClient.invalidateQueries({ queryKey: ["hibiki"] });
}

export function useSaveTag() {
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TagInput }) =>
      api<TagDto>(id ? "/tags/" + encodeURIComponent(id) : "/tags", id ? "PATCH" : "POST", input),
    onSuccess: changed,
  });
}

export function useDeleteTag() {
  return useMutation({
    mutationFn: (id: string) => api("/tags/" + encodeURIComponent(id), "DELETE"),
    onSuccess: changed,
  });
}

export async function saveNote(kind: keyof NotesIndex, id: string, text: string) {
  const saved = await api<{ text: string | null }>(`/notes/${kind}/${encodeURIComponent(id)}`, "PUT", { text });
  queryClient.setQueryData<NotesIndex>(tagKeys.notes, old => {
    if (!old) return old;
    const entries = { ...old[kind] };
    if (saved.text !== null) entries[id] = saved.text;
    else delete entries[id];
    return { ...old, [kind]: entries };
  });
  return saved;
}
