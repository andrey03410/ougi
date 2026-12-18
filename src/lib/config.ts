import { Platform } from "react-native";
import Storage from "expo-sqlite/kv-store";

const SERVER_KEY = "ougi.server";

/** Default Hibiki address: build setting, otherwise the host machine as seen from an emulator. */
export function defaultServer(): string {
  const configured = process.env.EXPO_PUBLIC_HIBIKI_URL;
  if (configured) return configured.replace(/\/+$/, "");
  return Platform.OS === "android" ? "http://10.0.2.2:8790" : "http://localhost:8790";
}

let server: string | undefined;

export function getServer(): string {
  if (server === undefined) server = Storage.getItemSync(SERVER_KEY) ?? defaultServer();
  return server;
}

export function setServer(value: string) {
  server = normalizeServer(value);
  Storage.setItemSync(SERVER_KEY, server);
}

export function normalizeServer(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/]+/i.test(trimmed)) throw new Error("Адрес должен начинаться с http:// или https://");
  return trimmed;
}

/** Absolute URL of a server path such as /files/abc or /api/items/x/artwork. */
export function absoluteUrl(path: string): string {
  return /^https?:\/\//.test(path) ? path : `${getServer()}${path.startsWith("/") ? "" : "/"}${path}`;
}
