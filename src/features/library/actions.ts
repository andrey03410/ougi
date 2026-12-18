// Library mutations and «play from this result», shared by the tab, the row menu and the selection bar.
import { api, ApiError } from "@/lib/api";
import type { ExternalUseDetails, ItemDto, TagDto } from "@/lib/hibiki/contracts";
import { useOffline, type OfflineItem } from "@/lib/offline";
import { enqueue, entryFromItem, entryFromOffline, playEntries, usePlayer, type PlayEntry } from "@/lib/player";
import { queryClient } from "@/lib/query";
import { confirm } from "@/ui/confirm";
import { mediaWord } from "@/lib/format";
import type { Performance } from "./taxonomy";

export const offlineHint = "Нет сети — изменения недоступны";

export function invalidateLibrary() {
  return queryClient.invalidateQueries({ queryKey: ["hibiki"] });
}

/** A record of the offline snapshot in the shape of the server's ItemDto (no sources). */
export function itemFromOffline(item: OfflineItem): ItemDto {
  return {
    id: item.id, title: item.title, originalTitle: item.title, kind: item.kind, duration: item.duration,
    createdAt: "", updatedAt: "", favorite: item.favorite, sources: [],
    performance: item.performance as ItemDto["performance"], voices: item.voices as ItemDto["voices"],
    tags: item.tags.map(tag => ({ id: tag.id, name: tag.name, color: "", group: tag.group as TagDto["group"], parentIds: tag.parentIds })),
  };
}

// ---------------------------------------------------------------- playback

/** Queue entries for ids: loaded server records first, the offline snapshot for the rest. */
export function entriesFor(ids: readonly string[], loaded: ReadonlyMap<string, ItemDto>): PlayEntry[] {
  const snapshot = useOffline.getState().snapshot;
  return ids.flatMap(id => {
    const item = loaded.get(id);
    if (item) return [entryFromItem(item)];
    const offline = snapshot[id];
    return offline ? [entryFromOffline(offline)] : [];
  });
}

/**
 * The site's «play from this row»: the queue is the whole result in order.
 * Loaded rows start at once; the tail of a long result is appended when its ids arrive.
 */
export function playResult(items: ItemDto[], index: number, tail?: () => Promise<string[]>) {
  const entries = items.map(entryFromItem);
  playEntries(entries, index);
  if (!tail) return;
  const firstId = entries[0]?.id;
  const count = entries.length;
  void tail().then(ids => {
    const state = usePlayer.getState();
    // Only extend the queue this tap started.
    if (state.original || state.entries[0]?.id !== firstId || state.entries.length !== count) return;
    const have = new Set(entries.map(entry => entry.id));
    const rest = ids.filter(id => !have.has(id));
    if (rest.length) enqueue(entriesFor(rest, new Map()));
  }).catch(() => undefined);
}

/** «Перемешать»: the whole result, a random record first. */
export function shuffleEntries(entries: PlayEntry[], options: { playlistId?: string } = {}) {
  if (!entries.length) return;
  playEntries(entries, Math.floor(Math.random() * entries.length), { shuffle: true, ...options });
}

// ---------------------------------------------------------------- changes

export async function setFavorite(id: string, favorite: boolean) {
  await api(`/items/${encodeURIComponent(id)}`, "PATCH", { favorite });
  await invalidateLibrary();
}

/** Adds and removes tags on one or many records in one request. */
export async function changeTags(ids: string[], change: { add: string[]; remove: string[] }) {
  if (!ids.length || (!change.add.length && !change.remove.length)) return;
  const patch = { ...(change.add.length ? { addTagIds: change.add } : {}), ...(change.remove.length ? { removeTagIds: change.remove } : {}) };
  if (ids.length === 1) await api(`/items/${encodeURIComponent(ids[0]!)}`, "PATCH", patch);
  else await api("/items/batch", "POST", { changes: ids.map(id => ({ id, ...patch })) });
  await invalidateLibrary();
}

export async function setFavorites(ids: string[], favorite: boolean) {
  await api("/items/batch", "POST", { changes: ids.map(id => ({ id, favorite })) });
  await invalidateLibrary();
}

/** Bulk «Исполнение» as on the site: «С вокалом» keeps the voices records already have. */
export async function setPerformance(ids: string[], performance: Performance) {
  const patch = performance === "vocal" ? { performance } : { performance, voices: [] };
  await api("/items/batch", "POST", { changes: ids.map(id => ({ id, ...patch })) });
  await invalidateLibrary();
}

function externalUses(error: unknown): ExternalUseDetails["items"] | null {
  if (!(error instanceof ApiError) || error.code !== "external_use") return null;
  const items = (error.details as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) ? items as ExternalUseDetails["items"] : [];
}

function usesText(items: ExternalUseDetails["items"]) {
  const lines = items.slice(0, 6).map(item => {
    const projects = [...new Set(item.uses.map(use => `${use.consumerTitle}: ${use.projectTitle}`))].slice(0, 3).join(", ");
    return `«${item.title}»${projects ? ` — ${projects}` : ""}`;
  });
  return lines.join("\n") + (items.length > 6 ? `\n…и ещё ${items.length - 6}` : "");
}

/**
 * Deletes records from the library after a confirmation; records used by connected
 * services are deleted only after a second, explicit answer. Returns the deleted ids.
 */
export async function deleteItems(items: { id: string; title: string; externalUses?: ItemDto["externalUses"] }[]): Promise<string[]> {
  if (!items.length) return [];
  const one = items.length === 1;
  const known = items.filter(item => item.externalUses?.length);
  const message = (one ? `«${items[0]!.title}» будет удалена из вашей медиатеки и ручных списков.`
    : `${items.length} ${mediaWord(items.length)} будут удалены из вашей медиатеки и ручных списков.`)
    + (known.length ? `\n\nИспользуются в подключённых сервисах:\n${usesText(known.map(item => ({ itemId: item.id, title: item.title, uses: item.externalUses! })))}` : "");
  if (!(await confirm(one ? "Удалить запись?" : "Удалить записи?", message, known.length ? "Удалить всё равно" : "Удалить"))) return [];
  const acknowledged = new Set(known.map(item => item.id));
  const deleted: string[] = [];
  const blocked: ExternalUseDetails["items"] = [];
  let failure: unknown;
  for (const item of items) {
    const path = `/items/${encodeURIComponent(item.id)}${acknowledged.has(item.id) ? "?acknowledgeExternalUse=1" : ""}`;
    try {
      await api(path, "DELETE");
      deleted.push(item.id);
    } catch (error) {
      const uses = externalUses(error);
      if (uses) blocked.push(...(uses.length ? uses : [{ itemId: item.id, title: item.title, uses: [] }]));
      else { failure = error; break; }
    }
  }
  // Marks may have appeared after the list loaded: show the server's list and ask again.
  if (!failure && blocked.length && await confirm("Записи используются", `Удаление затронет проекты подключённых сервисов:\n${usesText(blocked)}`, "Удалить всё равно")) {
    for (const entry of blocked) {
      try {
        await api(`/items/${encodeURIComponent(entry.itemId)}?acknowledgeExternalUse=1`, "DELETE");
        deleted.push(entry.itemId);
      } catch (error) { failure = error; break; }
    }
  }
  if (deleted.length) await invalidateLibrary();
  if (failure) throw failure;
  return deleted;
}

/** Server-side jobs of the row menu (YouTube download/refresh, local copy of a shared record). */
export async function startJob(kind: "youtube-download" | "youtube-refresh", itemId: string, mode?: "audio" | "video") {
  await api("/jobs", "POST", { kind, input: { itemId, mode } });
  await invalidateLibrary();
}

export async function createSharedCopy(itemId: string) {
  await api(`/items/${encodeURIComponent(itemId)}/shared-copy`, "POST", {});
  await invalidateLibrary();
}
