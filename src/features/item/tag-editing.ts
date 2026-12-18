// Port of hibiki/apps/web/src/tag-editing.ts (single-record part).
import type { ItemDto } from "@/lib/hibiki/contracts";
import { missingClassification } from "@/lib/hibiki/vendor/contracts/classification";
import type { Performance, TagCatalog, Voice } from "./taxonomy";

/** Classification of one item as edited on the record screen. */
export type Draft = { tagIds: string[]; performance: Performance; voices: Voice[] };

export function draftOf(item: Pick<ItemDto, "tags" | "performance" | "voices">): Draft {
  return {
    tagIds: item.tags.filter(tag => !tag.archived).map(tag => tag.id),
    performance: item.performance ?? "unknown",
    voices: item.voices ?? [],
  };
}

/** Last saved classification of an item, kept while lists still show the older copy. */
export type SavedDraft = { draft: Draft; updatedAt?: string; at: number };
export const savedDrafts = new Map<string, SavedDraft>();

/** Draft to start editing from: a save newer than the loaded copy wins. */
export function startDraft(item: Pick<ItemDto, "tags" | "performance" | "voices"> & { updatedAt?: string }, saved: SavedDraft | undefined, now = Date.now()) {
  if (saved && (item.updatedAt && saved.updatedAt ? saved.updatedAt > item.updatedAt : now - saved.at < 60_000)) return saved.draft;
  return draftOf(item);
}

export function sameDraft(a: Draft, b: Draft) {
  const ids = new Set(a.tagIds);
  return a.performance === b.performance && a.tagIds.length === b.tagIds.length && b.tagIds.every(id => ids.has(id))
    && a.voices.length === b.voices.length && b.voices.every(voice => a.voices.includes(voice));
}

export function toggleDraftTag(draft: Draft, id: string): Draft {
  return { ...draft, tagIds: draft.tagIds.includes(id) ? draft.tagIds.filter(other => other !== id) : [...draft.tagIds, id] };
}

export function applyTagChange(draft: Draft, change: { add: string[]; remove: string[] }): Draft {
  const kept = draft.tagIds.filter(id => !change.remove.includes(id));
  return { ...draft, tagIds: [...kept, ...change.add.filter(id => !kept.includes(id))] };
}

export function setPerformance(draft: Draft, performance: Performance): Draft {
  return { ...draft, performance, voices: performance === "vocal" ? draft.voices : [] };
}

export function toggleVoice(draft: Draft, voice: Voice): Draft {
  const voices = draft.voices.includes(voice) ? draft.voices.filter(other => other !== voice) : [...draft.voices, voice];
  return { ...draft, performance: "vocal", voices };
}

export const REQUIRED_PARTS = 6;

/** Filled required parts: source, artist, genre, mood, performance and voice (voice counts for OST). */
export function completeness(draft: Draft, catalog: TagCatalog) {
  const tags = draft.tagIds.flatMap(id => catalog.byId.get(id) ?? []);
  const missing = missingClassification(tags, draft.performance, draft.voices);
  const undecided = draft.performance === "unknown" ? 1 : 0;
  return { done: REQUIRED_PARTS - missing.length - undecided, total: REQUIRED_PARTS, missing };
}

/** Human summary of what changed, for the undo toast. */
export function describeChange(before: Draft, after: Draft, catalog: TagCatalog): string {
  const added = after.tagIds.filter(id => !before.tagIds.includes(id)).flatMap(id => catalog.byId.get(id) ?? []);
  const removed = before.tagIds.filter(id => !after.tagIds.includes(id)).flatMap(id => catalog.byId.get(id) ?? []);
  const parts = [...added.map(tag => "+ " + tag.name), ...removed.map(tag => "− " + tag.name)];
  if (before.performance !== after.performance || !sameDraft({ ...before, tagIds: [] }, { ...after, tagIds: [] })) parts.push("исполнение");
  if (!parts.length) return "Разметка сохранена";
  return "Разметка: " + (parts.length > 3 ? parts.slice(0, 3).join(", ") + ` и ещё ${parts.length - 3}` : parts.join(", "));
}

type Sender = (draft: Draft) => Promise<unknown>;

/**
 * Debounced, strictly sequential autosave. The latest draft wins: while one
 * request is in flight the next draft waits and only its newest value is sent.
 */
export class AutosaveQueue {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: Draft | undefined;
  private running: Promise<void> | undefined;
  saved: Draft;

  constructor(initial: Draft, private send: Sender, private events: {
    saved?: (before: Draft, after: Draft) => void;
    failed?: (error: Error, draft: Draft) => void;
    busy?: (busy: boolean) => void;
  } = {}, private delay = 450) {
    this.saved = initial;
  }

  schedule(draft: Draft) {
    this.pending = draft;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  /** Sends the pending draft now and resolves when everything queued is saved. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    while (this.running) await this.running;
    const draft = this.pending;
    this.pending = undefined;
    if (!draft || sameDraft(draft, this.saved)) return;
    const before = this.saved;
    this.events.busy?.(true);
    this.running = this.send(draft).then(() => {
      this.saved = draft;
      this.events.saved?.(before, draft);
    }, error => {
      this.events.failed?.(error as Error, draft);
    }).finally(() => {
      this.running = undefined;
      if (!this.pending) this.events.busy?.(false);
    });
    await this.running;
    if (this.pending && !this.timer) await this.flush();
  }

  get dirty() {
    return !!this.pending || !!this.running;
  }
}
