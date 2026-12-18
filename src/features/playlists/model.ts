// Pure playlist logic ported from hibiki/apps/web/src (playlist-rules.ts, RuleEditor.tsx, taxonomy.ts, main.tsx).
import type { PlaylistDefinition, PlaylistDto, PlaylistSummaryDto, Rule, TagDto } from "@/lib/hibiki/contracts";
import { mediaWord } from "@/lib/format";

export type HistoryRule = Extract<Rule, { type: "history" }>;
export type RuleCatalog = { tags: TagDto[]; playlists: { id: string; title: string }[] };

export const HISTORY_CONDITIONS: Record<HistoryRule["condition"], string> = {
  "never-started": "Ещё не слушал",
  "never-completed": "Ни разу не дослушал",
  "skipped-at-least": "Быстро пропускал несколько раз",
  "last-started-before": "Давно не включал",
};

export const RULE_TYPES: { value: Rule["type"]; label: string }[] = [
  { value: "items", label: "Выбранные записи" },
  { value: "tag", label: "Записи с тегом" },
  { value: "playlist", label: "Другой плейлист" },
  { value: "filter", label: "Фильтр медиатеки" },
  { value: "favorite", label: "Избранные записи" },
  { value: "history", label: "История прослушивания" },
  { value: "union", label: "Объединить — любое правило" },
  { value: "intersection", label: "Пересечь — все правила" },
  { value: "difference", label: "Добавить с исключениями" },
];

export const SORTS: { value: PlaylistDefinition["sort"]; label: string }[] = [
  { value: "source", label: "По порядку источников / выбора" },
  { value: "title", label: "По названию" },
  { value: "newest", label: "Сначала новые" },
  { value: "duration", label: "По длительности" },
  { value: "last-started", label: "Сначала давно включённые" },
];

export const TAG_GROUPS: Record<string, string> = {
  source: "Источник", artist: "Исполнитель", genre: "Жанр", mood: "Настроение", extra: "Дополнительно",
};

export function ruleDescription(rule: Rule, library: RuleCatalog): string {
  switch (rule.type) {
    case "items":
      return `${rule.ids.length} ${mediaWord(rule.ids.length)} вручную`;
    case "tag":
      return `Тег «${library.tags.find(t => t.id === rule.id)?.name ?? "не найден"}»`;
    case "playlist":
      return `Плейлист «${library.playlists.find(p => p.id === rule.id)?.title ?? "не найден"}»`;
    case "filter":
      return `Фильтр: ${rule.kind === "audio" ? "аудио" : rule.kind === "video" ? "видео" : "все записи"}${rule.local ? ", на устройстве" : ""}`;
    case "favorite":
      return "Избранные записи";
    case "history":
      if (rule.condition === "skipped-at-least") return `Быстрых пропусков — не меньше ${rule.count}`;
      if (rule.condition === "last-started-before") return `Последний запуск более ${rule.days} дней назад`;
      return HISTORY_CONDITIONS[rule.condition];
    case "union":
      return `Объединение ${rule.rules.length} правил`;
    case "intersection":
      return `Пересечение ${rule.rules.length} правил`;
    case "difference":
      return "Выбранные записи с исключениями";
  }
}

export function historyRule(condition: HistoryRule["condition"]): HistoryRule {
  if (condition === "skipped-at-least") return { type: "history", condition, count: 2 };
  if (condition === "last-started-before") return { type: "history", condition, days: 30 };
  return { type: "history", condition };
}

export function newRule(type: Rule["type"], library: RuleCatalog, playlistId?: string): Rule {
  switch (type) {
    case "items":
      return { type, ids: [] };
    case "playlist":
      return { type, id: library.playlists.find(p => p.id !== playlistId)?.id ?? "" };
    case "tag":
      return { type, id: activeTags(library.tags)[0]?.id ?? "" };
    case "filter":
    case "favorite":
      return { type };
    case "history":
      return historyRule("never-started");
    case "union":
    case "intersection":
      return { type, rules: [{ type: "items", ids: [] }] };
    case "difference":
      return { type, include: { type: "items", ids: [] }, exclude: { type: "items", ids: [] } };
  }
}

const collator = new Intl.Collator("ru", { sensitivity: "base", numeric: true });

export function activeTags(tags: readonly TagDto[]): TagDto[] {
  return tags.filter(t => !t.archived).sort((a, b) => collator.compare(a.name, b.name));
}

/** «Источник › Родитель › Тег» like the site's TagCatalog.paths; parents count for source tags only. */
export function tagPath(tag: TagDto, byId: ReadonlyMap<string, TagDto>, seen = new Set<string>()): string {
  const group = tag.group ?? "extra";
  if (group !== "source") return `${TAG_GROUPS[group] ?? group} › ${tag.name}`;
  const parent = tag.parentIds?.map(id => byId.get(id)).find((p): p is TagDto => !!p && !p.archived && !seen.has(p.id));
  if (!parent) return tag.name;
  return `${tagPath(parent, byId, new Set([...seen, tag.id]))} › ${tag.name}`;
}

export function matchesSearch(query: string, ...fields: (string | undefined | null)[]): boolean {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fields.filter(Boolean).join(" ").toLocaleLowerCase();
  return words.every(word => text.includes(word));
}

export function compositionDelta<T extends { id: string }>(current: readonly T[], proposed: readonly T[]) {
  const before = new Set(current.map(item => item.id));
  const after = new Set(proposed.map(item => item.id));
  return {
    added: proposed.filter(item => !before.has(item.id)),
    removed: current.filter(item => !after.has(item.id)),
  };
}

export function isManual(definition: PlaylistDefinition): boolean {
  return definition.rule.type === "items";
}

export function kindLabel(p: { youtubeLinked?: boolean; manual: boolean }, detail = false): string {
  if (p.youtubeLinked) return detail ? "СВЯЗАН С YOUTUBE" : "СВЯЗЬ С YOUTUBE";
  if (p.manual) return detail ? "ВАШ ПЛЕЙЛИСТ" : "ВАШ ВЫБОР";
  return detail ? "СОСТАВНОЙ ПЛЕЙЛИСТ" : "ПО ПРАВИЛАМ";
}

/** Summary card from a full playlist, used when the catalog falls back to GET /playlists. */
export function summaryOf(p: PlaylistDto, trackCount: number | null): PlaylistSummaryDto {
  const { definition, ...rest } = p;
  return { ...rest, manual: isManual(definition), trackCount };
}

/** Appends records to a manual playlist, keeping the order and skipping repeats. */
export function withAddedItems(definition: PlaylistDefinition, ids: string[]): { definition: PlaylistDefinition; added: number } {
  if (definition.rule.type !== "items") throw new Error("Записи вручную добавляются только в плейлист из выбранных записей");
  const present = new Set(definition.rule.ids);
  const fresh = [...new Set(ids)].filter(id => !present.has(id));
  const order = definition.manualOrder ? [...definition.manualOrder, ...fresh.filter(id => !definition.manualOrder!.includes(id))] : undefined;
  return {
    definition: { ...definition, rule: { type: "items", ids: [...definition.rule.ids, ...fresh] }, ...(order ? { manualOrder: order } : {}) },
    added: fresh.length,
  };
}

export function withoutItems(definition: PlaylistDefinition, ids: string[]): PlaylistDefinition {
  if (definition.rule.type !== "items") throw new Error("Убрать запись можно только из плейлиста из выбранных записей");
  const drop = new Set(ids);
  return {
    ...definition,
    rule: { type: "items", ids: definition.rule.ids.filter(id => !drop.has(id)) },
    ...(definition.manualOrder ? { manualOrder: definition.manualOrder.filter(id => !drop.has(id)) } : {}),
  };
}

/** Site reorder: the whole current order becomes the manual order with «source» sorting. */
export function withOrder(definition: PlaylistDefinition, order: string[]): PlaylistDefinition {
  return { ...definition, manualOrder: order, sort: "source" };
}

export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [entry] = next.splice(from, 1);
  next.splice(to, 0, entry!);
  return next;
}

export function sharedCount(trackCount: number, totalCount?: number | null): string {
  return totalCount == null ? `${trackCount} ${mediaWord(trackCount)}` : `Доступно по ссылке — ${trackCount} из ${totalCount}`;
}
