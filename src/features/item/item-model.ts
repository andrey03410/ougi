// Pure helpers of the record screen, ported from the site: ItemArtwork.tsx, source-delete.ts,
// visual-editor-model.ts, quality.ts and external-use.ts.
import { ApiError } from "@/lib/api";
import type {
  AudioClass, AudioQualityDto, ExternalUseDetails, ExternalUseDto, ItemAudioQualityDto, ItemDto, MediaQualityDto, SourceDto,
  TagDto, VideoQualityDto,
} from "@/lib/hibiki/contracts";
import type { OfflineItem } from "@/lib/offline";

/** Read-only ItemDto built from the offline snapshot, for browsing without network. */
export function itemFromOffline(o: OfflineItem): ItemDto {
  const tags: TagDto[] = o.tags.map(t => ({ id: t.id, name: t.name, color: "", group: t.group as TagDto["group"], parentIds: t.parentIds }));
  const sources: SourceDto[] = o.files.map(f => ({
    id: f.sourceId, provider: "local", status: "available", fileId: f.fileId, mime: f.mime, bytes: f.bytes, hash: f.hash,
    hasAudio: f.hasAudio ?? undefined,
  }));
  const q = o.preferred?.quality;
  return {
    id: o.id, title: o.title, originalTitle: o.title, kind: o.kind, duration: o.duration, createdAt: "", updatedAt: "",
    tags, sources, favorite: o.favorite, performance: o.performance as ItemDto["performance"], voices: o.voices as ItemDto["voices"],
    preferredSourceId: o.preferred?.sourceId,
    audioQuality: q && o.preferred ? { codec: q.format, format: q.format, class: q.class as AudioClass, name: q.label, label: q.label, sourceId: o.preferred.sourceId } : undefined,
    visual: o.visual ? { streamUrl: o.visual.url ?? `/files/${o.visual.fileId}`, duration: o.visual.duration, soundSourceId: o.preferred?.sourceId ?? "", revision: o.visual.revision } : undefined,
  };
}

/** Cover URL as on the site (ItemArtwork.artworkUrl); null when the record has no artwork. */
export function artworkUrl(source: Pick<SourceDto, "provider" | "thumbnail" | "externalId" | "shared"> | undefined, size: "thumb" | "cover") {
  if (!source?.thumbnail) return;
  if (source.shared && /^\/api\/(?:(?:shared|shared-playlists)\/[\w-]+\/items|shared-items)\/[\w-]+\/artwork$/.test(source.thumbnail))
    return `${source.thumbnail}?size=${size}`;
  if (source.provider === "youtube" && /^[\w-]{11}$/.test(source.externalId ?? ""))
    return `https://i.ytimg.com/vi/${source.externalId}/${size === "cover" ? "sddefault" : "default"}.jpg`;
  if (source.provider === "local" && /^\/api\/items\/[\w-]+\/artwork(?:\?v=[a-f0-9]{64})?$/.test(source.thumbnail))
    return `${source.thumbnail}${source.thumbnail.includes("?") ? "&" : "?"}size=${size}`;
}

/**
 * Why a source cannot be deleted: "hidden" for sources without a delete action, a hint for
 * protected files, null when deletion is allowed. The server repeats every check.
 */
export function deleteSourceBlock(item: Pick<ItemDto, "sources" | "visual">, source: SourceDto): "hidden" | string | null {
  if (source.shared || source.provider !== "local") return "hidden";
  if (!item.sources.some(other => other.id !== source.id && !other.shared && other.status === "available")) return "hidden";
  if (source.reason === "unsupported_codec" && item.sources.some(other => other.id !== source.id && other.quality?.origin))
    return "Оригинал подготовленной копии: хранит исходное качество, поэтому не удаляется.";
  if (item.visual?.soundSourceId === source.id) return "Даёт звук видеоряду. Чтобы удалить файл, сначала снимите видеоряд.";
  return null;
}

export function donorVideoFiles(sources: SourceDto[]) {
  return sources.filter(source => source.provider === "local" && !source.shared &&
    (source.status !== "unavailable" || source.reason === "unsupported_codec") &&
    (source.videoStreams ? source.videoStreams.length > 0 : source.mime?.startsWith("video/")));
}

/** An upload job names its streams only after the server inspected the file. */
export function offeredStreams(message?: string): NonNullable<SourceDto["videoStreams"]> {
  if (!message?.startsWith("Выберите videoStreamIndex:")) return [];
  return Array.from(message.matchAll(/(\d+) \(([^)]+)\)/g), ([, index, codec]) => ({ index: Number(index), codec: codec! }));
}

// ---------------------------------------------------------------- quality (quality.ts)

export const qualityClassLabels: Record<AudioClass, string> = { hires: "Hi-Res", lossless: "Без потерь", lossy: "С потерями" };
const number = (value: number, digits = 2) => value.toLocaleString("ru", { maximumFractionDigits: digits });
const layouts: Record<string, string> = { mono: "моно", stereo: "стерео" };

function channelsLabel(audio: Pick<AudioQualityDto, "channels" | "layout">) {
  if (audio.layout && layouts[audio.layout]) return layouts[audio.layout];
  if (audio.layout && /^\d\.\d/.test(audio.layout)) return audio.layout;
  if (audio.channels === 1 || audio.channels === 2) return audio.channels === 1 ? "моно" : "стерео";
  return audio.channels ? `${audio.channels} кан.` : undefined;
}

export function audioSummary(audio: AudioQualityDto) {
  const name = audio.profile && !audio.name.includes(audio.profile) ? `${audio.name} ${audio.profile}` : audio.name;
  return [name, audio.bitrate && `${audio.bitrate} kb/s`, audio.sampleRate && `${number(audio.sampleRate / 1000)} кГц`,
    audio.bitDepth && `${audio.bitDepth} бит${audio.float ? " float" : ""}`, channelsLabel(audio)].filter(Boolean).join(" · ");
}

export function videoSummary(video: VideoQualityDto) {
  return [video.profile ? `${video.name} ${video.profile}` : video.name, video.width && video.height && `${video.width}×${video.height}`,
    video.fps && `${number(video.fps)} fps`, video.bitrate && `${video.bitrate} kb/s`].filter(Boolean).join(" · ");
}

export function qualityTitle(quality: ItemAudioQualityDto) {
  return [qualityClassLabels[quality.class], audioSummary(quality), quality.prepared && "оригинал, играет подготовленная копия"]
    .filter(Boolean).join(" · ");
}

export type QualityRow = { label: string; value: string };
export function qualityRows(quality: MediaQualityDto, bytes?: number): QualityRow[] {
  const rows: QualityRow[] = [];
  const audio = quality.audio;
  if (audio) rows.push(quality.origin ? { label: "Копия", value: audioSummary(audio) }
    : { label: "Звук", value: `${qualityClassLabels[audio.class]} · ${audioSummary(audio)}` });
  if (quality.video) rows.push({ label: "Видео", value: videoSummary(quality.video) });
  rows.push({ label: "Файл", value: [quality.container, quality.bitrate && `${quality.bitrate} kb/s`,
    bytes && `${number(bytes / 1024 / 1024, 1)} МБ`].filter(Boolean).join(" · ") });
  if (quality.origin) {
    const origin = quality.origin.audio;
    rows.push({ label: "Оригинал", value: [quality.origin.container, origin && `${qualityClassLabels[origin.class]} · ${audioSummary(origin)}`]
      .filter(Boolean).join(" · ") });
  }
  return rows;
}

export function formatMegabytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
}

// ---------------------------------------------------------------- external uses (external-use.ts)

export type ExternalUseItem = ExternalUseDetails["items"][number];

const isUse = (value: unknown): value is ExternalUseDto => {
  const use = value as Partial<ExternalUseDto> | null;
  return !!use && typeof use.consumer === "string" && typeof use.consumerTitle === "string" &&
    typeof use.projectId === "string" && typeof use.projectTitle === "string" && typeof use.url === "string" &&
    (use.state === "draft" || use.state === "published");
};

/** The records and projects of an `external_use` refusal, or null for any other error. */
export function externalUseItems(error: unknown): ExternalUseItem[] | null {
  if (!(error instanceof ApiError) || error.code !== "external_use") return null;
  const items = (error.details as { items?: unknown } | undefined)?.items;
  if (!Array.isArray(items)) return null;
  return items.flatMap(entry => {
    const item = entry as Partial<ExternalUseItem> | null;
    if (!item || typeof item.itemId !== "string" || typeof item.title !== "string" || !Array.isArray(item.uses)) return [];
    return [{ itemId: item.itemId, title: item.title, uses: item.uses.filter(isUse) }];
  });
}

/** DELETE and upload requests carry the owner's answer in the query string. */
export function acknowledgedPath(path: string, acknowledged: boolean) {
  return acknowledged ? path + (path.includes("?") ? "&" : "?") + "acknowledgeExternalUse=1" : path;
}

export function sortedUses(uses: ExternalUseDto[]) {
  return [...uses].sort((a, b) => Number(b.state === "published") - Number(a.state === "published") ||
    a.consumerTitle.localeCompare(b.consumerTitle, "ru") || a.projectTitle.localeCompare(b.projectTitle, "ru"));
}
export const useStateLabel = (state: ExternalUseDto["state"]) => state === "published" ? "опубликовано" : "черновик";

/** Projects that use exactly this file; an empty list leaves the server's refusal to name them. */
export function sourceExternalUses(item: Pick<ItemDto, "id" | "title" | "externalUses">,
  source: { fileId?: string; externalUse?: true }): ExternalUseItem[] {
  if (!source.externalUse || !source.fileId) return [];
  const uses = item.externalUses?.filter(use => use.fileIds?.includes(source.fileId!)) ?? [];
  return uses.length ? [{ itemId: item.id, title: item.title, uses }] : [];
}

export function itemExternalUses(item: Pick<ItemDto, "id" | "title" | "externalUses">): ExternalUseItem[] {
  return item.externalUses?.length ? [{ itemId: item.id, title: item.title, uses: item.externalUses }] : [];
}

/** Text of the site's ExternalUseWarning for a native confirmation. */
export function externalUseWarning(items: ExternalUseItem[], action: string) {
  const published = items.some(item => item.uses.some(use => use.state === "published"));
  const head = `${items.length > 1 ? "Записи используются" : "Запись используется"} в других сервисах. ` +
    `${action} может оставить ${published ? "опубликованные проекты" : "проекты"} без звука или видео.`;
  const list = items.flatMap(item => sortedUses(item.uses).map(use =>
    `• ${items.length > 1 ? item.title + ": " : ""}${use.consumerTitle} · ${use.projectTitle} (${useStateLabel(use.state)})`));
  return [head, ...list].join("\n");
}
