import { createHmac, timingSafeEqual } from "node:crypto";

/** HMAC-signed JSON for cookies: `<base64url json>.<base64url mac>`, with an expiry inside. */
export function seal(secret: string, purpose: string, value: object, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...value, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  return `${body}.${mac(secret, purpose, body)}`;
}

export function unseal<T>(secret: string, purpose: string, sealed: string | undefined): T | null {
  if (!sealed) return null;
  const [body, signature, extra] = sealed.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(mac(secret, purpose, body));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const value = JSON.parse(Buffer.from(body, "base64url").toString()) as T & { exp?: number };
    if (typeof value.exp !== "number" || value.exp * 1000 <= Date.now()) return null;
    return value;
  } catch {
    return null;
  }
}

function mac(secret: string, purpose: string, body: string): string {
  return createHmac("sha256", secret).update(purpose + "\n" + body).digest("base64url");
}
