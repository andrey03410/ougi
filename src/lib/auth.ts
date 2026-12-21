import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { AppState, Linking, Platform } from "react-native";
import { create } from "zustand";
import { getIssuer, getOugiUrl, setIssuer } from "./config";

const ACCESS_KEY = "ougi.kaname.access";
const REFRESH_KEY = "ougi.kaname.refresh";
const EXPIRES_KEY = "ougi.kaname.expires";
const USER_KEY = "ougi.user";
export const AUTH_REDIRECT = "ougi://auth";
/** Refresh this long before the access token ends: queued media keep a valid header (T01: 12 h tokens). */
const REFRESH_AHEAD_MS = 2 * 60 * 60 * 1000;
/** Renewal margin: 2 h, but at most half of the token's life, so short tokens do not renew in a loop. */
const refreshAhead = () => Math.min(REFRESH_AHEAD_MS, lifetimeMs / 2);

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

/** Hibiki profile of the account (`id` empty until Hibiki answered once). */
export type SessionUser = { id: string; login: string };
type AuthState = {
  ready: boolean;
  /** Kaname access token of the app (aud ougi, hibiki); kept while signed in, even when stale offline. */
  token: string | null;
  user: SessionUser | null;
  /** Kaname refused the stored sign-in: downloaded music still plays, sync needs a new sign-in. */
  expired: boolean;
};

export const useAuth = create<AuthState>(() => ({ ready: false, token: null, user: null, expired: false }));

let expiresAt = 0;
/** Bumped by sign-in and sign-out: a refresh started for an older session must not touch the new one. */
let generation = 0;
const RETRY_MS = 5 * 60 * 1000;
let lifetimeMs = REFRESH_AHEAD_MS * 6;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

export function authToken(): string | null {
  return useAuth.getState().token;
}

export async function restoreSession() {
  const [token, refresh, expires, user] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY), SecureStore.getItemAsync(REFRESH_KEY),
    SecureStore.getItemAsync(EXPIRES_KEY), SecureStore.getItemAsync(USER_KEY),
  ]);
  const signedIn = Boolean(token && refresh);
  const saved = (expires ?? "").split(":");
  expiresAt = Number(saved[0]) || 0;
  lifetimeMs = Number(saved[1]) || lifetimeMs;
  useAuth.setState({ ready: true, token: signedIn ? token : null, user: signedIn && user ? (JSON.parse(user) as SessionUser) : null, expired: false });
  if (signedIn) scheduleRefresh();
}

export async function saveUser(user: SessionUser) {
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
  useAuth.setState({ user });
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const endpoint = (issuer: string, name: "auth" | "token" | "logout") => `${issuer}/protocol/openid-connect/${name}`;

/** Where to sign in: the Ougi site names the Kaname issuer and the app client (T04). */
async function signInSettings(): Promise<{ issuer: string; clientId: string }> {
  let response: Response;
  try {
    response = await fetch(`${getOugiUrl()}/api/config`, { signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error("Нет связи с сайтом Ougi");
  }
  const data = await response.json().catch(() => undefined);
  if (!response.ok || typeof data?.issuer !== "string" || typeof data?.clientId !== "string")
    throw new Error(`Сайт Ougi не ответил (${response.status})`);
  setIssuer(data.issuer);
  return { issuer: data.issuer.replace(/\/+$/, ""), clientId: data.clientId };
}

let clientId = "ougi-app";

type TokenResponse = { access_token: string; refresh_token?: string; expires_in?: number };

async function storeTokens(tokens: TokenResponse) {
  lifetimeMs = (tokens.expires_in ?? 300) * 1000;
  expiresAt = Date.now() + lifetimeMs;
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, tokens.access_token),
    tokens.refresh_token ? SecureStore.setItemAsync(REFRESH_KEY, tokens.refresh_token) : Promise.resolve(),
    SecureStore.setItemAsync(EXPIRES_KEY, `${expiresAt}:${lifetimeMs}`),
  ]);
  useAuth.setState({ token: tokens.access_token, expired: false });
  scheduleRefresh();
}

async function tokenRequest(issuer: string, form: Record<string, string>): Promise<{ status: number; data: any }> {
  const response = await fetch(endpoint(issuer, "token"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, data: await response.json().catch(() => undefined) };
}

/**
 * Sign-in through Kaname (Ougi 02, T08): the system browser shows the Kaname login,
 * Keycloak returns a code to ougi://auth, the code with the PKCE verifier becomes an
 * access token and an offline refresh token (no expiry, О4).
 */
export async function signInWithKaname(): Promise<void> {
  generation++;
  const settings = await signInSettings();
  clientId = settings.clientId;
  const verifier = base64url(Crypto.getRandomBytes(48));
  const challenge = base64url(
    new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier))),
  );
  const state = base64url(Crypto.getRandomBytes(16));
  const url = `${endpoint(settings.issuer, "auth")}?${new URLSearchParams({
    client_id: clientId, response_type: "code", redirect_uri: AUTH_REDIRECT, scope: "openid offline_access",
    state, code_challenge: challenge, code_challenge_method: "S256",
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
  if (!code) throw new Error(queryParam(returned, "error_description") ?? "Kaname не выдал код входа");
  let exchanged: { status: number; data: any };
  try {
    exchanged = await tokenRequest(settings.issuer, {
      grant_type: "authorization_code", code, redirect_uri: AUTH_REDIRECT, client_id: clientId, code_verifier: verifier,
    });
  } catch {
    throw new Error("Нет связи с Kaname");
  }
  if (exchanged.status !== 200 || !exchanged.data?.access_token || !exchanged.data?.refresh_token)
    throw new Error(exchanged.data?.error_description ?? `Не удалось войти (${exchanged.status})`);
  await storeTokens(exchanged.data);
}

let refreshing: Promise<boolean> | null = null;

/**
 * Renews the access token with the stored refresh token; one request for all callers.
 * true — renewed; false — no network or Kaname unavailable (the old token stays);
 * a refused sign-in marks the session expired.
 */
export function refreshTokens(): Promise<boolean> {
  refreshing ??= (async () => {
    const started = generation;
    const issuer = getIssuer();
    const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
    if (!issuer || !refresh) return false;
    let result: { status: number; data: any };
    try {
      result = await tokenRequest(issuer, { grant_type: "refresh_token", refresh_token: refresh, client_id: clientId });
    } catch {
      return false;
    }
    // Signed out or signed in again meanwhile: this answer belongs to a session that no longer exists.
    if (started !== generation) return false;
    if (result.status === 200 && result.data?.access_token) {
      await storeTokens(result.data);
      return true;
    }
    // Only a refused sign-in ends it (revoked, suspended, session gone); other errors are an outage.
    if (result.data?.error === "invalid_grant") markExpired();
    return false;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

function scheduleRefresh(delay?: number) {
  clearTimeout(refreshTimer);
  const wait = delay ?? Math.max(0, expiresAt - refreshAhead() - Date.now());
  // Long timers are unreliable in the background: wake at least every 30 minutes, renew only when due.
  // The app also checks on resume (ensureFreshToken). storeTokens re-arms after a renewal;
  // a failed attempt (no network, Keycloak down) tries again in 5 minutes.
  refreshTimer = setTimeout(async () => {
    if (Date.now() <= expiresAt - refreshAhead()) return scheduleRefresh();
    const renewed = await refreshTokens();
    const { token, expired } = useAuth.getState();
    if (!renewed && token && !expired) scheduleRefresh(RETRY_MS);
  }, Math.min(wait, 30 * 60 * 1000));
}

/** Renews a token that is close to its end, e.g. on resume or before building a play queue. */
export async function ensureFreshToken(): Promise<void> {
  if (!useAuth.getState().token || useAuth.getState().expired) return;
  if (Date.now() > expiresAt - refreshAhead()) await refreshTokens();
}

AppState.addEventListener("change", state => { if (state === "active") void ensureFreshToken(); });

/** Ends the Kaname session of this phone and forgets the tokens. */
export async function forgetSession() {
  generation++;
  const issuer = getIssuer();
  const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
  if (issuer && refresh)
    await fetch(endpoint(issuer, "logout"), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, refresh_token: refresh }).toString(),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  clearTimeout(refreshTimer);
  await Promise.all([ACCESS_KEY, REFRESH_KEY, EXPIRES_KEY, USER_KEY].map(key => SecureStore.deleteItemAsync(key)));
  useAuth.setState({ token: null, user: null, expired: false });
}

export function markExpired() {
  if (useAuth.getState().token) useAuth.setState({ expired: true });
}
