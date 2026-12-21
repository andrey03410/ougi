// Uploads of files picked on the phone. Bytes go to Hibiki exactly as stored on
// the device (multipart, no re-encoding), the same routes as the site's ImportModal.
import { File, Paths, UploadType } from "expo-file-system";
import { ApiError, authHeaders } from "@/lib/api";
import { refreshTokens } from "@/lib/auth";
import { absoluteUrl } from "@/lib/config";
import type { ItemDto, JobDto } from "@/lib/hibiki/contracts";

export type PickedFile = { uri: string; name: string; size: number; mimeType?: string };

async function send<T>(path: string, file: PickedFile, field: string, signal: AbortSignal,
  onProgress: (sent: number) => void): Promise<T> {
  let result;
  try {
    result = await new File(file.uri).upload(absoluteUrl(`/api${path}`), {
      httpMethod: "POST",
      uploadType: UploadType.MULTIPART,
      fieldName: field,
      mimeType: file.mimeType || "application/octet-stream",
      headers: authHeaders(),
      signal,
      // Multipart framing makes bytesSent slightly larger than the file itself.
      onProgress: ({ bytesSent }) => onProgress(Math.min(bytesSent, file.size)),
    });
  } catch (error) {
    signal.throwIfAborted();
    throw new ApiError("NETWORK", "Связь прервалась. Повторите загрузку этого файла.", undefined, error);
  }
  let data: { error?: { code?: string; message?: string; details?: unknown } } & Record<string, unknown> = {};
  try {
    data = result.body ? JSON.parse(result.body) : {};
  } catch {
    // Keep the status-based message below.
  }
  if (result.status < 200 || result.status >= 300) {
    // Renew the token for the next attempt; a refused renewal marks the sign-in itself.
    if (result.status === 401) void refreshTokens();
    throw new ApiError(data.error?.code ?? "REQUEST_FAILED",
      data.error?.message ?? `Не удалось загрузить файл (${result.status})`, result.status, data.error?.details);
  }
  return data as T;
}

/** Media files: POST /api/items/upload, one request per file so progress and failures are per file. */
export function uploadMedia(file: PickedFile, signal: AbortSignal, onProgress: (sent: number) => void) {
  return send<{ items: ItemDto[] }>("/items/upload", file, "files", signal, onProgress);
}

/**
 * Hibiki archive: POST /api/imports/upload creates an «import» job that checks
 * the archive; the owner applies it from Jobs. (The site's resumable PUT upload
 * needs byte slices of the file, which the native uploader does not send.)
 */
export function uploadArchive(file: PickedFile, signal: AbortSignal, onProgress: (sent: number) => void) {
  return send<JobDto>("/imports/upload", file, "file", signal, onProgress);
}

/** Removes the picker's cache copy once it is no longer needed. */
export function discardCopy(file: PickedFile) {
  try {
    const copy = new File(file.uri);
    if (copy.exists && copy.uri.startsWith(Paths.cache.uri)) copy.delete();
  } catch {
    // The system clears the cache folder on its own.
  }
}
