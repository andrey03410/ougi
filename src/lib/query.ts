import { QueryCache, QueryClient, onlineManager } from "@tanstack/react-query";
import NetInfo from "@react-native-community/netinfo";
import { ApiError, isNetworkError } from "./api";

let serverCheck: (() => void) | null = null;
/** A request that cannot reach the server asks the offline module to check it (listening-only mode). */
export function onServerUnreachable(check: () => void) { serverCheck = check; }

onlineManager.setEventListener(setOnline => NetInfo.addEventListener(state => setOnline(state.isConnected !== false)));

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: error => { if (isNetworkError(error)) serverCheck?.(); } }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      retry: (count, error) => !(error instanceof ApiError && error.status && error.status < 500) && count < 2,
      networkMode: "offlineFirst",
    },
    mutations: { networkMode: "online" },
  },
});
