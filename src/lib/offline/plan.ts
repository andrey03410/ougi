import type { FileRole, OfflineItem } from "./types";

// Pure planning of what lives on the phone; no native modules, unit-tested.

export type Wanted = { key: string; itemId: string; fileId: string; role: FileRole; url: string; bytes: number | null; hash: string | null; mime?: string };

export function extension(mime: string | undefined, role: FileRole, soundView = false): string {
  if (role === "artwork") return "img";
  const m = (mime ?? "").toLowerCase();
  if (m.includes("flac")) return "flac";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("ogg") || m.includes("opus")) return "ogg";
  if (m.includes("wav")) return "wav";
  if (m.includes("webm")) return "webm";
  if (m.includes("matroska")) return "mkv";
  if (m.startsWith("audio/") && (m.includes("mp4") || m.includes("aac") || m.includes("m4a"))) return "m4a";
  if (m.startsWith("video/") || m.includes("mp4")) return soundView ? "m4a" : "mp4";
  return "bin";
}

export function safe(name: string) {
  return name.replace(/[^A-Za-z0-9_.-]/g, "_");
}

/** Files one record needs on the phone: sound, optional video and the cover. */
export function filesFor(item: OfflineItem, video: boolean): Wanted[] {
  const p = item.preferred;
  if (!item.playable || !p) return [];
  const out: Wanted[] = [];
  const audioOnly = p.kind === "video" && !video && p.audio;
  out.push(audioOnly
    ? { key: `audio:${p.fileId}:${p.hash}:sound`, itemId: item.id, fileId: p.fileId, role: "audio", url: p.audio!.url,
        bytes: p.audio!.bytes ?? null, hash: null, mime: p.audio!.mime }
    : { key: `audio:${p.fileId}:${p.hash}`, itemId: item.id, fileId: p.fileId, role: "audio", url: p.url ?? `/files/${p.fileId}`,
        bytes: p.bytes, hash: p.hash, mime: p.mime });
  const visual = item.visual;
  if (video && visual && visual.fileId !== p.fileId)
    out.push({ key: `video:${visual.fileId}:${visual.hash}`, itemId: item.id, fileId: visual.fileId, role: "video",
      url: visual.url ?? `/files/${visual.fileId}`, bytes: visual.bytes ?? fileBytes(item, visual.fileId), hash: visual.hash, mime: "video/mp4" });
  if (item.artworkPath)
    out.push({ key: `artwork:${item.id}:${p.hash.slice(0, 16)}`, itemId: item.id, fileId: p.fileId, role: "artwork",
      url: sizedArtwork(item.artworkPath, "cover"), bytes: null, hash: null });
  return out;
}

export function fileBytes(item: OfflineItem, fileId: string): number | null {
  return item.files.find(f => f.fileId === fileId)?.bytes ?? null;
}

/** The snapshot's artwork path at the given size; the server may already put a size in it. */
export function sizedArtwork(path: string, size: "thumb" | "cover"): string {
  if (/[?&]size=/.test(path)) return path.replace(/([?&])size=[^&]*/, `$1size=${size}`);
  return `${path}${path.includes("?") ? "&" : "?"}size=${size}`;
}
