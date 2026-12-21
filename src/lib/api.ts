import { absoluteUrl } from "./config";
import { authToken, refreshTokens } from "./auth";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status?: number,
    /** Machine-readable context of the refusal, e.g. the list of an external_use warning. */
    public details?: unknown,
  ) {
    super(message);
  }
}

const REQUEST_TIMEOUT_MS = 45_000;

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = authToken();
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

export async function apiResponse(path: string, options: RequestInit = {}, retried = false): Promise<Response> {
  const headers = new Headers(options.headers);
  for (const [key, value] of Object.entries(authHeaders())) headers.set(key, value);
  // React Native has no request timeout: a server that accepts and never answers would hang forever.
  // Uploads (FormData) and callers with their own signal manage time themselves.
  const upload = typeof FormData !== "undefined" && options.body instanceof FormData;
  const timeout = !options.signal && !upload ? new AbortController() : null;
  const timer = timeout ? setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS) : undefined;
  let response: Response;
  try {
    response = await fetch(absoluteUrl(`/api${path}`), { ...options, headers, signal: options.signal ?? timeout?.signal });
  } catch (error) {
    options.signal?.throwIfAborted();
    throw new ApiError("NETWORK", "Нет связи с сервером Hibiki", undefined, error);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => undefined);
    // The Kaname token ended: renew it once and repeat (a refused renewal marks the sign-in expired).
    if (response.status === 401 && !retried && !(options.body instanceof FormData) && (await refreshTokens()))
      return apiResponse(path, options, true);
    throw new ApiError(
      data?.error?.code ?? "REQUEST_FAILED",
      data?.error?.message ?? `Не удалось выполнить запрос (${response.status})`,
      response.status,
      data?.error?.details,
    );
  }
  return response;
}

/** Same signature as the site's api(): JSON in, JSON out, FormData passes through. */
export async function api<T = any>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const form = typeof FormData !== "undefined" && body instanceof FormData;
  const response = await apiResponse(path, {
    method,
    signal,
    headers: body !== undefined && !form ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError("BAD_RESPONSE", "Не удалось прочитать ответ сервера. Повторите запрос.", response.status);
  }
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.code === "NETWORK";
}
