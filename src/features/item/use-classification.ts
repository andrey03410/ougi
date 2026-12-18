import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { ItemDto } from "@/lib/hibiki/contracts";
import { toast } from "@/ui/toast";
import { invalidateLibrary } from "./queries";
import { AutosaveQueue, describeChange, savedDrafts, startDraft, type Draft } from "./tag-editing";
import type { TagCatalog } from "./taxonomy";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Classification draft of one record with the site's autosave: debounced PATCH of
 * tagIds/performance/voices, an undo toast after each save, a flush when the screen closes.
 */
export function useClassification(item: ItemDto, catalog: TagCatalog) {
  const initial = useMemo(() => startDraft(item, savedDrafts.get(item.id)), [item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<Draft>(initial);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scheduleRefresh = (delay = 1500) => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(invalidateLibrary, delay);
  };

  const queue = useMemo(() => {
    const q: AutosaveQueue = new AutosaveQueue(initial, next => {
      // Remembered before the request so a reopen during the save already sees it.
      const previous = savedDrafts.get(item.id);
      savedDrafts.set(item.id, { draft: next, at: Date.now() });
      return api<ItemDto>(`/items/${encodeURIComponent(item.id)}`, "PATCH", {
        tagIds: next.tagIds, performance: next.performance, voices: next.voices,
      }).then(saved => { savedDrafts.set(item.id, { draft: next, updatedAt: saved?.updatedAt, at: Date.now() }); }, error => {
        if (previous) savedDrafts.set(item.id, previous); else savedDrafts.delete(item.id);
        throw error;
      });
    }, {
      busy: busy => setStatus(old => busy ? "saving" : old === "error" ? "error" : "saved"),
      saved: (before, after) => {
        scheduleRefresh();
        toast(describeChange(before, after, catalogRef.current), {
          action: { label: "Отменить", run: () => { setDraft(before); q.schedule(before); void q.flush(); } },
        });
      },
      failed: error => { setStatus("error"); toast(error.message, { tone: "error" }); },
    });
    return q;
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    void queue.flush().then(() => { clearTimeout(refreshTimer.current); invalidateLibrary(); });
  }, [queue]);

  function change(next: Draft) {
    setDraft(next);
    queue.schedule(next);
  }
  return { draft, change, status };
}
