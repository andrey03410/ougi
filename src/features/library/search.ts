// Port of hibiki/apps/web/src/library-search.ts and the search state of LibrarySearchControls.tsx.
import { create } from "zustand";
import type { BrowserLibrarySearch } from "@/lib/hibiki/contracts";
import { filterLabels, missingLabels, type TagCatalog, type TagGroup } from "./taxonomy";
import { qualityFilterLabel } from "./quality";

type PreviousSort = Exclude<BrowserLibrarySearch["sort"], "recent">;
/** `tagAll` lists tag groups whose selected tags must all match (default: any of them). */
export type LibrarySearch = BrowserLibrarySearch & { previousSort?: PreviousSort; tagAll?: TagGroup[] };
export type LibrarySort = LibrarySearch["sort"];
export type LibraryView = "list" | "browse";

export const librarySorts = {
  "added-desc": "Сначала новые", "added-asc": "Сначала старые",
  "title-asc": "Название ↑", "title-desc": "Название ↓",
  "duration-asc": "Сначала короткие", "duration-desc": "Сначала длинные",
  "quality-desc": "Лучшее качество", "quality-asc": "Худшее качество",
  popular: "Чаще слушаю", recent: "Недавно слушал", random: "В случайном порядке",
} satisfies Record<LibrarySort, string>;

/** Sorts the phone can apply to the offline snapshot; the rest keep the snapshot order. */
export const offlineSorts: LibrarySort[] = ["title-asc", "title-desc", "duration-asc", "duration-desc", "quality-desc", "quality-asc", "random"];

export const libraryKinds = { "": "Все", audio: "Аудио", video: "Видео" } satisfies Record<LibrarySearch["kind"], string>;
export const libraryProviders = {
  "": "Любой", youtube: "YouTube", local: "Есть локальная копия",
  "working-local": "Есть рабочая локальная копия",
} satisfies Record<LibrarySearch["provider"], string>;
export const libraryStatuses = {
  "": "Любая", available: "Есть доступный источник", unknown: "Статус неизвестен",
  unavailable: "Нет рабочего источника",
} satisfies Record<LibrarySearch["availability"], string>;

export const defaultLibrarySearch: LibrarySearch = {
  query: "", kind: "", tagIds: [], minDuration: "", maxDuration: "",
  addedFrom: "", addedThrough: "", provider: "", availability: "", favoriteOnly: false, audioQuality: [],
  sort: "added-desc", tagMode: "and", performanceFilter: "", needsClassification: false,
};

export function newRandomSeed() {
  return `${Math.floor(Math.random() * 2 ** 32)}-${Math.floor(Math.random() * 2 ** 32)}`;
}

export function changeLibrarySort(current: LibrarySearch, sort: LibrarySort): LibrarySearch {
  const previousSort = sort === "recent" && current.sort !== "recent" ? current.sort as PreviousSort : current.previousSort;
  const randomSeed = sort === "random" ? current.randomSeed ?? newRandomSeed() : current.randomSeed;
  return { ...current, sort, randomSeed, previousSort };
}

export function resetLibraryFilters({ query, sort, previousSort, randomSeed }: LibrarySearch): LibrarySearch {
  return { ...defaultLibrarySearch, query, sort, previousSort, randomSeed, tagAll: [] };
}

/** «Records with this tag» from other screens. */
export function librarySearchForTag(current: LibrarySearch, id: string): LibrarySearch {
  const sort = current.sort === "recent" ? current.previousSort ?? "added-desc" : current.sort;
  return { ...resetLibraryFilters(current), query: "", tagIds: [id], sort };
}

function durationBound(value: string) {
  const seconds = Number(value);
  return value.trim() && Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}
export { durationBound };

export const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00`));

export type FilterCondition = { key: string; label: string; advanced: boolean; clear: (search: LibrarySearch) => LibrarySearch };

/** Non-tag conditions shown as removable chips (tags are listed by group separately). */
export function libraryFilterConditions(search: LibrarySearch): FilterCondition[] {
  const conditions: FilterCondition[] = [];
  function add(field: Exclude<keyof LibrarySearch, "query" | "sort" | "tagIds">, label: string, advanced = false) {
    conditions.push({ key: field, label, advanced, clear: current => ({ ...current, [field]: defaultLibrarySearch[field] }) });
  }
  if (search.performanceFilter) add("performanceFilter", filterLabels[search.performanceFilter]);
  if (search.missingGroup) {
    conditions.push({ key: "missingGroup", label: "Не указано · " + missingLabels[search.missingGroup], advanced: true,
      clear: current => ({ ...current, needsClassification: false, missingGroup: undefined }) });
  } else if (search.needsClassification) add("needsClassification", "Требуют разметки", true);
  if (search.kind) add("kind", libraryKinds[search.kind], true);
  if (search.favoriteOnly) add("favoriteOnly", "Избранное");
  for (const value of search.audioQuality ?? []) {
    conditions.push({ key: `quality:${value}`, label: "Качество · " + qualityFilterLabel(value), advanced: false,
      clear: current => ({ ...current, audioQuality: current.audioQuality.filter(other => other !== value) }) });
  }
  if (search.provider) add("provider", libraryProviders[search.provider], true);
  if (search.availability) add("availability", libraryStatuses[search.availability], true);
  if (durationBound(search.minDuration) !== undefined) add("minDuration", `Длительность от ${search.minDuration} с`, true);
  if (durationBound(search.maxDuration) !== undefined) add("maxDuration", `Длительность до ${search.maxDuration} с`, true);
  if (isDate(search.addedFrom)) add("addedFrom", `Добавлено с ${search.addedFrom}`, true);
  if (isDate(search.addedThrough)) add("addedThrough", `Добавлено по ${search.addedThrough}`, true);
  return conditions;
}

/** Number of active filters for the badge of the filter button (tags included, source tabs excluded). */
export function activeFilterCount(search: LibrarySearch, catalog: TagCatalog): number {
  const tags = search.tagIds.filter(id => catalog.byId.get(id)?.group !== "source").length;
  return tags + libraryFilterConditions(search).length;
}

export function hasAnyFilter(search: LibrarySearch): boolean {
  return !!(search.query.trim() || search.tagIds.length || libraryFilterConditions(search).length);
}

// ---------------------------------------------------------------- state of the tab

type Updater = LibrarySearch | ((current: LibrarySearch) => LibrarySearch);

type LibraryState = {
  search: LibrarySearch;
  view: LibraryView;
  setSearch: (next: Updater) => void;
  setView: (view: LibraryView) => void;
};

/** Search state lives for the app session, like the site keeps it per browser tab. */
export const useLibraryState = create<LibraryState>(set => ({
  search: defaultLibrarySearch,
  view: "list",
  setSearch: next => set(state => ({ search: typeof next === "function" ? next(state.search) : next })),
  setView: view => set({ view }),
}));
