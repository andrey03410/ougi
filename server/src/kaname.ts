import { z } from "zod";

export type Account = { subject: string; login: string; sites: { id: string; url: string }[] };
export class AccessError extends Error {
  constructor(readonly statusCode: 403 | 503, message: string) { super(message); }
}

const accountSchema = z.object({
  subject: z.string().min(1),
  login: z.string().min(1),
  sites: z.array(z.object({ id: z.string().min(1), url: z.string().url() })),
});

/**
 * Kaname answers whether the account is active and which sites it may use
 * (Kaname 07, GET /internal/v1/ougi/:subject). Positive answers are reused for a minute.
 */
export function kanameDirectory(baseUrl: string, token: string, fetcher: typeof fetch = fetch, ttlMs = 60_000) {
  const cache = new Map<string, { account: Account; expires: number }>();
  return async function account(subject: string): Promise<Account> {
    const cached = cache.get(subject);
    if (cached && cached.expires > Date.now()) return cached.account;
    let response: Response;
    try {
      response = await fetcher(`${baseUrl}/internal/v1/ougi/${encodeURIComponent(subject)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new AccessError(503, "Kaname недоступен. Попробуйте позже.");
    }
    if (response.status === 403) {
      cache.delete(subject);
      throw new AccessError(403, "Доступ закрыт: аккаунт Kaname не активен.");
    }
    if (!response.ok) throw new AccessError(503, "Kaname недоступен. Попробуйте позже.");
    const account = accountSchema.parse(await response.json());
    if (cache.size > 1000) cache.clear();
    cache.set(subject, { account, expires: Date.now() + ttlMs });
    return account;
  };
}
