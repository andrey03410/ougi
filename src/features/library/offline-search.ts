// Search over the offline snapshot (P05): what the phone can answer without the server.
import type { OfflineItem } from "@/lib/offline";
import { hash } from "@/ui/tag-colors";
import { qualityClasses, qualityMatches } from "./quality";
import { durationBound, type LibrarySearch } from "./search";
import { tagSetsFor } from "./filters";
import { TagCatalog, tagNameOrder, type CatalogTag } from "./taxonomy";

/** Tag catalog built from the snapshot, for browsing and filters without the server. */
export function snapshotCatalog(snapshot: Record<string, OfflineItem>, order: readonly string[]): TagCatalog {
  const tags = new Map<string, CatalogTag>();
  for (const id of order) {
    for (const tag of snapshot[id]?.tags ?? []) {
      if (!tags.has(tag.id)) tags.set(tag.id, { id: tag.id, name: tag.name, group: tag.group as CatalogTag["group"], parentIds: tag.parentIds });
    }
  }
  return new TagCatalog([...tags.values()]);
}

function terms(query: string) {
  return query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
}

function seeded(seed: string) {
  let a = hash(seed) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const qualityRank = (item: OfflineItem) => {
  const c = item.preferred?.quality?.class;
  const index = c ? (qualityClasses as readonly string[]).indexOf(c) : -1;
  return index < 0 ? 99 : index;
};

export type OfflineResult = { ids: string[]; counts: Record<string, number>; audioCounts: Record<string, number> };

/** Filters and sorts the snapshot like the server would, for the filters the snapshot can answer. */
export function searchSnapshot(snapshot: Record<string, OfflineItem>, order: readonly string[], search: LibrarySearch, catalog: TagCatalog): OfflineResult {
  const words = terms(search.query);
  const sets = search.tagIds.length ? tagSetsFor(search, catalog.byId) : [];
  const ancestorCache = new Map<string, Set<string>>();
  const ancestors = (id: string) => {
    let value = ancestorCache.get(id);
    if (!value) { value = catalog.ancestors(id); ancestorCache.set(id, value); }
    return value;
  };
  const min = durationBound(search.minDuration);
  const max = durationBound(search.maxDuration);
  const perf = search.performanceFilter ?? "";
  const items: OfflineItem[] = [];
  for (const id of order) {
    const item = snapshot[id];
    if (!item) continue;
    if (search.kind && item.kind !== search.kind) continue;
    if (search.favoriteOnly && !item.favorite) continue;
    if (min !== undefined && (item.duration === null || item.duration < min)) continue;
    if (max !== undefined && (item.duration === null || item.duration > max)) continue;
    if (perf === "ost" && item.performance !== "ost") continue;
    if (perf === "vocal" && item.performance !== "vocal") continue;
    if ((perf === "male" || perf === "female") && (item.performance !== "vocal" || !item.voices.includes(perf))) continue;
    if (!qualityMatches(search.audioQuality, item.preferred?.quality ?? null)) continue;
    if (sets.length) {
      // A selected section also matches records of its subsections.
      const has = (tagId: string) => item.tags.some(tag => tag.id === tagId || (tag.group === "source" && ancestors(tag.id).has(tagId)));
      if (!sets.every(set => set.all ? set.ids.every(has) : set.ids.some(has))) continue;
    }
    if (words.length) {
      const text = [item.title, ...item.artists, ...item.sourcePath, ...item.extras, ...item.tags.map(tag => tag.name)].join(" ").toLocaleLowerCase();
      if (!words.every(word => text.includes(word))) continue;
    }
    items.push(item);
  }
  const sort = search.sort;
  if (sort.startsWith("title")) items.sort((a, b) => tagNameOrder.compare(a.title, b.title) * (sort.endsWith("desc") ? -1 : 1));
  else if (sort.startsWith("duration")) {
    items.sort((a, b) => {
      if (a.duration === null || b.duration === null) return Number(a.duration === null) - Number(b.duration === null);
      return (a.duration - b.duration) * (sort.endsWith("desc") ? -1 : 1);
    });
  } else if (sort.startsWith("quality")) items.sort((a, b) => (qualityRank(a) - qualityRank(b)) * (sort === "quality-asc" ? -1 : 1));
  else if (sort === "random") {
    const random = seeded(search.randomSeed ?? "seed");
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j]!, items[i]!];
    }
  }
  const counts: Record<string, number> = {};
  const audioCounts: Record<string, number> = {};
  for (const item of items) {
    const seen = new Set<string>();
    for (const tag of item.tags) {
      seen.add(tag.id);
      if (tag.group === "source") ancestors(tag.id).forEach(id => seen.add(id));
    }
    seen.forEach(id => { counts[id] = (counts[id] ?? 0) + 1; });
    const q = item.preferred?.quality;
    if (q?.class) {
      audioCounts[q.class] = (audioCounts[q.class] ?? 0) + 1;
      if (q.format) audioCounts[`${q.class}.${q.format}`] = (audioCounts[`${q.class}.${q.format}`] ?? 0) + 1;
    }
  }
  return { ids: items.map(item => item.id), counts, audioCounts };
}
