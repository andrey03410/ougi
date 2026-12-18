// Port of hibiki/apps/web/src/taxonomy.ts (the part the tag directory needs).
import type { TagDto, TagGroup } from "@/lib/hibiki/contracts";

export type { TagGroup };
export const groups = {
  source: "Источник",
  artist: "Исполнитель",
  genre: "Жанр",
  mood: "Настроение",
  extra: "Дополнительно",
} as const;
export const groupKeys = Object.keys(groups) as TagGroup[];
export const missingLabels: Record<string, string> = {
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

/** Words of the query must all occur in the joined fields (site's library-search matchesSearch). */
export function matchesSearch(query: string, ...fields: (string | undefined)[]) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fields.join(" ").toLocaleLowerCase();
  return words.every(word => text.includes(word));
}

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
    return this.active.filter(tag => (!group || groupOf(tag) === group)
      && (!q || [tag.name, ...(tag.aliases ?? [])].some(name => normalize(name).includes(q))));
  }
}
