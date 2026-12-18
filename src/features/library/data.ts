// Server data of the library tab: tag catalog and paged results (port of library-pages.ts).
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { ItemDto, LibraryPageDto, TagDto } from "@/lib/hibiki/contracts";
import { searchBody } from "./filters";
import type { LibrarySearch } from "./search";
import { TagCatalog } from "./taxonomy";

export const libraryKeys = {
  tags: ["hibiki", "library", "tags"] as const,
  pages: (body: unknown) => ["hibiki", "library", "page", body] as const,
};

export function useLibraryTags(enabled: boolean) {
  const query = useQuery({
    queryKey: libraryKeys.tags,
    queryFn: ({ signal }) => api<{ tags: TagDto[] }>("/tags", "GET", undefined, signal).then(result => result.tags),
    enabled,
    staleTime: 60_000,
  });
  const catalog = useMemo(() => new TagCatalog(query.data ?? []), [query.data]);
  return { catalog, tags: query.data, loaded: !!query.data, error: query.error };
}

/** The value after it stopped changing for `delay` ms (search typing). */
export function useDebounced<T>(value: T, delay: number): T {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setCurrent(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return current;
}

/** Errors after which the tab lists the offline snapshot instead of the server. */
export function fallsBackToSnapshot(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "NETWORK" || error.code === "browser_session_required");
}

export function useLibraryPages(search: LibrarySearch, catalog: TagCatalog, enabled: boolean) {
  const query = useDebounced(search.query, 250);
  const debounced = useMemo(() => ({ ...search, query }), [search, query]);
  const body = useMemo(() => searchBody(debounced, catalog), [debounced, catalog]);
  const pages = useInfiniteQuery({
    queryKey: libraryKeys.pages(body),
    queryFn: ({ pageParam, signal }) => api<LibraryPageDto>("/library/page", "POST", { ...body, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.nextCursor ?? undefined,
    enabled,
    placeholderData: previous => previous,
    retry: (count, error) => !(error instanceof ApiError && (error.status ?? 0) < 500 && error.code !== "NETWORK") && count < 1,
  });
  const items = useMemo<ItemDto[]>(() => {
    const seen = new Set<string>();
    return (pages.data?.pages ?? []).flatMap(page => page.items).filter(item => !seen.has(item.id) && !!seen.add(item.id));
  }, [pages.data]);
  const first = pages.data?.pages[0];
  // A changed library invalidates the cursors: start again from the first page.
  const changed = pages.error instanceof ApiError && pages.error.code === "library_changed";
  const { refetch } = pages;
  useEffect(() => { if (changed) void refetch(); }, [changed, refetch]);
  return {
    body,
    items,
    total: first?.total ?? 0,
    tagCounts: first?.tagCounts,
    audioCounts: first?.audioCounts,
    loading: pages.isPending && enabled,
    refreshing: pages.isRefetching && !pages.isFetchingNextPage,
    fetchingMore: pages.isFetchingNextPage,
    hasMore: !!pages.hasNextPage,
    error: pages.error,
    stale: pages.isPlaceholderData,
    more: () => { if (pages.hasNextPage && !pages.isFetchingNextPage && !pages.isError) void pages.fetchNextPage(); },
    refetch: () => pages.refetch(),
  };
}

/** Whole ordered result (POST /api/library/ids); used for the full play queue and «select all». */
export async function resultIds(body: ReturnType<typeof searchBody>): Promise<string[]> {
  const result = await api<{ ids: string[] }>("/library/ids", "POST", body);
  return result.ids;
}

/** Section covers of the browse view; best effort. */
export async function sectionCovers(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const result = await api<{ covers: Record<string, string> }>("/library/section-covers", "POST", { ids: ids.slice(0, 100) });
  return result.covers ?? {};
}
