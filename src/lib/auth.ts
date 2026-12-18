import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform } from "react-native";
import { create } from "zustand";
import { absoluteUrl, getServer } from "./config";

const TOKEN_KEY = "ougi.hibiki.token";
const USER_KEY = "ougi.hibiki.user";
export const AUTH_REDIRECT = "ougi://auth";

/** `ougi://auth?…`; Android Custom Tabs deliver it as `ougi:///auth?…`. */
export function isAuthRedirect(url: string): boolean {
  return /^ougi:\/{2,3}auth(\?|$)/.test(url);
}

let pendingRedirect: ((url: string) => void) | null = null;

/** Called by the router's native intent hook and by Linking: hands the redirect to the waiting sign-in. */
export function completeAuthRedirect(url: string) {
  if (isAuthRedirect(url)) pendingRedirect?.(url);
}

function queryParam(url: string, name: string): string | null {
  const match = new RegExp(`[?&]${name}=([^&#]*)`).exec(url);
  return match ? decodeURIComponent(match[1]!.replace(/\+/g, " ")) : null;
}

export type SessionUser = { id: string; login: string };
type AuthState = {
  ready: boolean;
  token: string | null;
  user: SessionUser | null;
  /** Server refused the stored token: downloaded music still plays, sync needs a new sign-in. */
  expired: boolean;
};

export const useAuth = create<AuthState>(() => ({ ready: false, token: null, user: null, expired: false }));

export function authToken(): string | null {
  return useAuth.getState().token;
}

export async function restoreSession() {
  const [token, user] = await Promise.all([SecureStore.getItemAsync(TOKEN_KEY), SecureStore.getItemAsync(USER_KEY)]);
  useAuth.setState({ ready: true, token, user: user ? (JSON.parse(user) as SessionUser) : null, expired: false });
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deviceName(): string {
  const model = [Device.manufacturer, Device.modelName].filter(Boolean).join(" ");
  return `Ougi · ${model || Device.osName || "телефон"}`.slice(0, 100);
}

/**
 * Device sign-in (Hibiki 34): the system browser shows the site's own login
 * (Kaname or local), Hibiki returns a one-time code to ougi://auth, and the
 * code with the PKCE verifier becomes a device token.
 */
export async function signIn(): Promise<SessionUser> {
  const verifier = base64url(Crypto.getRandomBytes(48));
  const challenge = base64url(
    new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier))),
  );
  const state = base64url(Crypto.getRandomBytes(16));
  const url = `${getServer()}/api/auth/device?${new URLSearchParams({
    challenge, state, name: deviceName(), redirect: AUTH_REDIRECT,
  })}`;
  const redirect = new Promise<string>(resolve => { pendingRedirect = resolve; });
  const linking = Linking.addEventListener("url", event => completeAuthRedirect(event.url));
  let returned: string;
  try {
    returned = await Promise.race([
      redirect,
      WebBrowser.openAuthSessionAsync(url, AUTH_REDIRECT).then(async result => {
        if (result.type === "success" && isAuthRedirect(result.url)) return result.url;
        // On Android the browser may report «dismiss» just before the app receives the link.
        const late = await Promise.race([redirect, new Promise<null>(r => setTimeout(() => r(null), 2000))]);
        if (late) return late;
        throw new Error(result.type === "cancel" || result.type === "dismiss" ? "Вход отменён" : "Вход не завершён");
      }),
    ]);
  } finally {
    pendingRedirect = null;
    linking.remove();
    // iOS closes its auth session here; Android has nothing to dismiss and throws.
    if (Platform.OS === "ios") {
      try { WebBrowser.dismissAuthSession(); } catch { /* already closed */ }
    }
  }
  if (queryParam(returned, "state") !== state) throw new Error("Ответ входа не совпал с запросом. Попробуйте ещё раз.");
  const code = queryParam(returned, "code");
  if (!code) throw new Error(queryParam(returned, "error_description") ?? "Сервер не выдал код входа");
  const response = await fetch(absoluteUrl("/api/auth/device/token"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, verifier }),
  });
  const data = await response.json().catch(() => undefined);
  if (!response.ok || !data?.token) throw new Error(data?.error?.message ?? `Не удалось войти (${response.status})`);
  await SecureStore.setItemAsync(TOKEN_KEY, data.token);
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.user));
  useAuth.setState({ token: data.token, user: data.user, expired: false });
  return data.user;
}

export async function signOut() {
  const token = authToken();
  if (token)
    await fetch(absoluteUrl("/api/auth/device/logout"), { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(USER_KEY)]);
  useAuth.setState({ token: null, user: null, expired: false });
}

export function markExpired() {
  if (useAuth.getState().token) useAuth.setState({ expired: true });
}
