import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { authHeaders } from "./api";
import { refreshTokens } from "./auth";
import { getOugiUrl, getServer, setServer } from "./config";

/** Services of the aggregator as the Ougi site lists them for the account (Ougi 02, О5). */
export type ServiceId = "hibiki" | "tsudoi" | "asobiba" | "douga";
export type Service = { id: ServiceId; title: string; url: string | null; state: "available" | "soon" | "denied" };
type Me = { login: string; services: Service[] };

const ME_KEY = "ougi.services";
const LAST_KEY = "ougi.lastService";

function cached(): Me | null {
  try {
    const raw = Storage.getItemSync(ME_KEY);
    return raw ? (JSON.parse(raw) as Me) : null;
  } catch {
    return null;
  }
}

export const useServices = create<{ me: Me | null; lastService: ServiceId | null }>(() => ({
  me: cached(),
  lastService: (Storage.getItemSync(LAST_KEY) as ServiceId | null) ?? null,
}));

export class ServicesError extends Error {
  constructor(readonly status: number | null, message: string) { super(message); }
}

/** Fresh list from the Ougi site; offline the cached one stays. Hibiki's address comes from here. */
export async function refreshServices(retried = false): Promise<Me> {
  let response: Response;
  try {
    response = await fetch(`${getOugiUrl()}/api/me`, { headers: authHeaders(), signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new ServicesError(null, "Нет связи с сайтом Ougi");
  }
  if (response.status === 401 && !retried && (await refreshTokens())) return refreshServices(true);
  const data = await response.json().catch(() => undefined);
  if (!response.ok) throw new ServicesError(response.status, data?.message ?? `Сайт Ougi не ответил (${response.status})`);
  const me = data as Me;
  Storage.setItemSync(ME_KEY, JSON.stringify(me));
  useServices.setState({ me });
  const hibiki = me.services.find(service => service.id === "hibiki" && service.state === "available");
  if (hibiki?.url && hibiki.url.replace(/\/+$/, "") !== getServer()) setServer(hibiki.url);
  return me;
}

export function openService(id: ServiceId) {
  Storage.setItemSync(LAST_KEY, id);
  useServices.setState({ lastService: id });
}

export function forgetServices() {
  Storage.removeItemSync(ME_KEY);
  Storage.removeItemSync(LAST_KEY);
  useServices.setState({ me: null, lastService: null });
}
