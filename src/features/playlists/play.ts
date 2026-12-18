// Starting a playlist: the whole order goes to the queue (site: player.start with queueIds).
import type { ItemDto } from "@/lib/hibiki/contracts";
import { localCopy, useOffline } from "@/lib/offline";
import { entryFromItem, entryFromOffline, playEntries, type PlayEntry } from "@/lib/player";
import { fetchItems, fetchPlayback, isOfflineError } from "./api";

export type PlayRequest = {
  shuffle?: boolean;
  /** Record to start from; otherwise the first one, or a random one when shuffled. */
  startId?: string;
  /** Known order and records (the detail page), to skip requests. */
  ids?: string[];
  items?: ItemDto[];
};

async function orderOf(id: string, known?: string[]): Promise<{ ids: string[]; items: ItemDto[] }> {
  const offline = useOffline.getState();
  if (known) return { ids: known, items: [] };
  if (!offline.online) return { ids: offline.playlistIds[id] ?? [], items: [] };
  try {
    return await fetchPlayback(id);
  } catch (error) {
    const saved = offline.playlistIds[id];
    if (isOfflineError(error) && saved) return { ids: saved, items: [] };
    throw error;
  }
}

/** Builds the queue: snapshot entries first (fast, works offline), the rest from the server in chunks. */
export async function playlistEntries(id: string, request: PlayRequest = {}): Promise<PlayEntry[]> {
  const { ids, items } = await orderOf(id, request.ids);
  const known = new Map<string, ItemDto>([...items, ...(request.items ?? [])].map(item => [item.id, item]));
  const { snapshot, online, items: states } = useOffline.getState();
  const missing = ids.filter(x => !known.has(x) && !snapshot[x]);
  if (online && missing.length) {
    try {
      for (const item of await fetchItems(missing)) known.set(item.id, item);
    } catch (error) {
      if (!isOfflineError(error)) throw error;
    }
  }
  const entries = ids.flatMap(x => {
    const item = known.get(x);
    if (item) return [entryFromItem(item)];
    const offline = snapshot[x];
    return offline ? [entryFromOffline(offline)] : [];
  });
  // Without network only what is on the phone can play.
  return online ? entries : entries.filter(e => localCopy(e.id)?.audio || states[e.id]?.state === "done");
}

/** Returns how many records went to the queue. */
export async function playPlaylist(id: string, request: PlayRequest = {}): Promise<number> {
  const entries = await playlistEntries(id, request);
  if (!entries.length) return 0;
  let index = request.startId ? Math.max(0, entries.findIndex(e => e.id === request.startId)) : 0;
  if (request.shuffle && !request.startId && entries.length > 1) index = Math.floor(Math.random() * entries.length);
  playEntries(entries, index, { playlistId: id, shuffle: !!request.shuffle });
  return entries.length;
}
