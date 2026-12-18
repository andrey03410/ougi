// Port of hibiki/apps/web/src/taxonomy.ts (the parts the library needs).
import type { ItemDto, LibrarySearch as ServerSearch, TagDto } from "@/lib/hibiki/contracts";

export type TagGroup = NonNullable<TagDto["group"]>;
export type Performance = NonNullable<ItemDto["performance"]>;
export type Voice = NonNullable<ItemDto["voices"]>[number];
export type PerformanceFilter = NonNullable<ServerSearch["performanceFilter"]>;

export const groups = {
  source: "Источник",
  artist: "Исполнитель",
  genre: "Жанр",
  mood: "Настроение",
  extra: "Дополнительно",
} as const;
export const groupKeys = Object.keys(groups) as TagGroup[];
export const missingLabels = {
  source: groups.source,
  artist: groups.artist,
  genre: groups.genre,
  mood: groups.mood,
  performance: "Исполнение",
  voice: "Голос",
} as const;
export const filterLabels = {
  ost: "Без вокала (OST)",
  male: "Мужской вокал",
  female: "Женский вокал",
  vocal: "С вокалом",
} as const;

export function normalize(value: string) {
  return value.trim().toLocaleLowerCase();
}

/** Minimal tag shape: server tags and offline snapshot tags both fit. */
export type CatalogTag = Pick<TagDto, "id" | "name"> & Partial<Pick<TagDto, "group" | "color" | "aliases" | "parentIds" | "archived">>;

export function groupOf(tag: { group?: string | null }): TagGroup {
  return (tag.group as TagGroup | undefined) ?? "extra";
}

export const tagNameOrder = new Intl.Collator("ru", { sensitivity: "base", numeric: true });

export class TagCatalog {
  readonly active: CatalogTag[];
  readonly byId: Map<string, CatalogTag>;
  readonly children = new Map<string, CatalogTag[]>();
  private pathCache = new Map<string, string[]>();

  constructor(tags: readonly CatalogTag[]) {
    this.active = tags.filter(t => !t.archived).sort((a, b) => tagNameOrder.compare(a.name, b.name));
    this.byId = new Map(this.active.map(t => [t.id, t]));
    for (const tag of this.active) {
      if (groupOf(tag) !== "source") continue;
      const parents = tag.parentIds?.filter(id => this.byId.has(id)) ?? [];
      for (const id of parents.length ? parents : [""]) {
        const siblings = this.children.get(id) ?? [];
        siblings.push(tag);
        this.children.set(id, siblings);
      }
    }
  }

  paths(id: string, ancestors = new Set<string>()): string[] {
    const cached = this.pathCache.get(id);
    if (cached) return cached;
    const tag = this.byId.get(id);
    if (!tag || ancestors.has(id)) return [];
    const parents = groupOf(tag) === "source" ? (tag.parentIds ?? []) : [];
    const chain = new Set([...ancestors, id]);
    const prefixes = parents.flatMap(parent => this.paths(parent, chain));
    const paths = prefixes.length
      ? prefixes.map(p => p + " › " + tag.name)
      : [groupOf(tag) === "source" ? tag.name : groups[groupOf(tag)] + " › " + tag.name];
    this.pathCache.set(id, paths);
    return paths;
  }

  /** Every ancestor id of a source tag (for offline matching of a selected section). */
  ancestors(id: string): Set<string> {
    const out = new Set<string>();
    const pending = [...(this.byId.get(id)?.parentIds ?? [])];
    while (pending.length) {
      const next = pending.pop()!;
      if (out.has(next)) continue;
      out.add(next);
      pending.push(...(this.byId.get(next)?.parentIds ?? []));
    }
    return out;
  }

  find(query: string, group?: TagGroup) {
    const q = normalize(query);
    return this.active.filter(tag => (!group || groupOf(tag) === group)
      && (!q || [tag.name, ...(tag.aliases ?? [])].some(name => normalize(name).includes(q))));
  }
}

export function itemPerformance(performance?: Performance, voices: Voice[] = []): { filter: PerformanceFilter; label: string } {
  if (performance === "ost") return { filter: "ost", label: filterLabels.ost };
  if (performance !== "vocal") return { filter: "", label: "Исполнение не указано" };
  if (!voices.length) return { filter: "vocal", label: "С вокалом, голос не указан" };
  if (voices.includes("male") && voices.includes("female")) return { filter: "vocal", label: "Мужской и женский вокал" };
  return { filter: voices[0]!, label: filterLabels[voices[0]!] };
}
