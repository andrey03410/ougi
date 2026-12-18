import { useMutation, useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { api } from "@/lib/api";
import { useOnline } from "@/lib/offline";
import { queryClient } from "@/lib/query";
import { toast, toastError } from "@/ui/toast";
import { keys, type ApiTokenRow } from "./api";

/** Personal tokens of the account: agent tokens (MCP) and device tokens (Ougi), GET /api/tokens. */
export function useTokens() {
  const online = useOnline();
  const query = useQuery({
    queryKey: keys.tokens,
    queryFn: async ({ signal }) => (await api<{ tokens: ApiTokenRow[] }>("/tokens", "GET", undefined, signal)).tokens,
    enabled: online,
    staleTime: 0,
  });
  const all = query.data ?? [];
  return { query, agents: all.filter(t => t.kind !== "device"), devices: all.filter(t => t.kind === "device") };
}

export function useRevokeToken(success: string) {
  return useMutation({
    mutationFn: (id: string) => api(`/tokens/${encodeURIComponent(id)}`, "DELETE"),
    onSuccess: () => toast(success),
    onError: toastError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.tokens }),
  });
}

export function useCreateToken() {
  return useMutation({
    mutationFn: (name: string) => api<{ id: string; name: string; token: string; createdAt: string }>("/tokens", "POST", { name }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.tokens }),
  });
}

export async function copyText(value: string, success: string) {
  try {
    await Clipboard.setStringAsync(value);
    toast(success);
  } catch {
    toast("Не удалось скопировать. Выделите и скопируйте текст вручную.", { tone: "error" });
  }
}
