import { absoluteUrl } from "./config";
import { authToken, markExpired } from "./auth";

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

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = authToken();
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

export async function apiResponse(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  for (const [key, value] of Object.entries(authHeaders())) headers.set(key, value);
  let response: Response;
  try {
    response = await fetch(absoluteUrl(`/api${path}`), { ...options, headers });
  } catch (error) {
    options.signal?.throwIfAborted();
    throw new ApiError("NETWORK", "Нет связи с сервером Hibiki", undefined, error);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => undefined);
    if (response.status === 401) markExpired();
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
