import Storage from "expo-sqlite/kv-store";

const OUGI_KEY = "ougi.site";
const SERVER_KEY = "ougi.server";
const ISSUER_KEY = "ougi.issuer";

/** Production Ougi site; a build for the local stand sets EXPO_PUBLIC_OUGI_URL. */
const PRODUCTION_OUGI = "https://923573.cloud4box.ru:8448";

export function defaultOugiUrl(): string {
  return (process.env.EXPO_PUBLIC_OUGI_URL || PRODUCTION_OUGI).replace(/\/+$/, "");
}

let ougi: string | undefined;
/** The Ougi site: sign-in settings, services of the account, releases (Ougi 02). */
export function getOugiUrl(): string {
  if (ougi === undefined) ougi = Storage.getItemSync(OUGI_KEY) ?? defaultOugiUrl();
  return ougi;
}
export function setOugiUrl(value: string) {
  ougi = normalizeServer(value);
  Storage.setItemSync(OUGI_KEY, ougi);
}

let server: string | undefined;
/** Hibiki address as Kaname lists it for the account; empty until the first sign-in. */
export function getServer(): string {
  if (server === undefined) server = Storage.getItemSync(SERVER_KEY) ?? "";
  return server;
}
export function setServer(value: string) {
  server = normalizeServer(value);
  Storage.setItemSync(SERVER_KEY, server);
}

let issuer: string | undefined;
export function getIssuer(): string | null {
  if (issuer === undefined) issuer = Storage.getItemSync(ISSUER_KEY) ?? "";
  return issuer || null;
}
export function setIssuer(value: string) {
  issuer = value.replace(/\/+$/, "");
  Storage.setItemSync(ISSUER_KEY, issuer);
}

export function normalizeServer(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/]+/i.test(trimmed)) throw new Error("Адрес должен начинаться с http:// или https://");
  return trimmed;
}

/** Absolute URL of a Hibiki path such as /files/abc or /api/items/x/artwork. */
export function absoluteUrl(path: string): string {
  return /^https?:\/\//.test(path) ? path : `${getServer()}${path.startsWith("/") ? "" : "/"}${path}`;
}
