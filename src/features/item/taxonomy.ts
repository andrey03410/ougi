// Port of hibiki/apps/web/src/taxonomy.ts (catalog part) and the source-tree helpers of library-filters.ts.
import type { ItemDto, TagDto } from "@/lib/hibiki/contracts";

export type TagGroup = NonNullable<TagDto["group"]>;
export type Performance = NonNullable<ItemDto["performance"]>;
export type Voice = NonNullable<ItemDto["voices"]>[number];

export const groups = {
  source: "Источник",
  artist: "Исполнитель",
  genre: "Жанр",
  mood: "Настроение",
  extra: "Дополнительно",
} as const satisfies Record<TagGroup, string>;
export const groupKeys = Object.keys(groups) as TagGroup[];
export const missingLabels = {
  source: groups.source,
  artist: groups.artist,
  genre: groups.genre,
  mood: groups.mood,
  performance: "Исполнение",
  voice: "Голос",
};

export function normalize(value: string) {
  return value.trim().toLocaleLowerCase();
}
export function groupOf(tag: Pick<TagDto, "group">): TagGroup {
  return tag.group ?? "extra";
}
export const tagNameOrder = new Intl.Collator("ru", { sensitivity: "base", numeric: true });

export class TagCatalog {
  readonly active: TagDto[];
  readonly byId: Map<string, TagDto>;
  readonly children = new Map<string, TagDto[]>();
  private pathCache = new Map<string, string[]>();

  constructor(tags: readonly TagDto[]) {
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

  find(query: string, group?: TagGroup) {
    const q = normalize(query);
    return this.active.filter(
      tag => (!group || groupOf(tag) === group) &&
        (!q || [tag.name, ...(tag.aliases ?? [])].some(name => normalize(name).includes(q))),
    );
  }
}

/** Root-to-tag chain of a source tag along its first known parent. */
export function sourceTrail(catalog: TagCatalog, id: string): TagDto[] {
  const trail: TagDto[] = [];
  const seen = new Set<string>();
  let tag = catalog.byId.get(id);
  while (tag && !seen.has(tag.id)) {
    trail.unshift(tag);
    seen.add(tag.id);
    const parent = tag.parentIds?.find(parentId => catalog.byId.has(parentId));
    tag = parent ? catalog.byId.get(parent) : undefined;
  }
  return trail;
}

export function sourceChildren(catalog: TagCatalog, id: string) {
  return [...(catalog.children.get(id) ?? [])];
}

/** Label of a tag in lists: the tree path for sources, the name otherwise. */
export function tagLabel(tag: TagDto, catalog: TagCatalog) {
  return groupOf(tag) === "source" ? catalog.paths(tag.id)[0] ?? tag.name : tag.name;
}
