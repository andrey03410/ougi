// Port of the quality facet helpers of hibiki/apps/web/src/quality.ts.
import type { AudioClass } from "@/lib/hibiki/contracts";

export const qualityClasses: readonly AudioClass[] = ["hires", "lossless", "lossy"];
export const qualityClassLabels: Record<AudioClass, string> = { hires: "Hi-Res", lossless: "Без потерь", lossy: "С потерями" };
export const qualityClassHints: Record<AudioClass, string> = {
  hires: "Без потерь, больше 16 бит или 48 кГц",
  lossless: "FLAC, ALAC, WAV и другие форматы без потерь",
  lossy: "AAC, MP3, Opus, Vorbis и другие форматы со сжатием с потерями",
};
const formatLabels: Record<string, string> = {
  flac: "FLAC", alac: "ALAC", pcm: "WAV / PCM", wavpack: "WavPack", ape: "APE", tta: "TTA", truehd: "TrueHD", mlp: "MLP",
  wmalossless: "WMA Lossless", aac: "AAC", mp3: "MP3", mp2: "MP2", opus: "Opus", vorbis: "Vorbis", adpcm: "ADPCM",
  wma: "WMA", ac3: "AC-3", dts: "DTS", speex: "Speex", other: "Другие",
};

export function formatLabel(format: string) {
  return formatLabels[format] ?? format.toUpperCase();
}

export function qualityFilterLabel(value: string) {
  const [first, format] = value.split(".");
  if ((qualityClasses as readonly string[]).includes(first!))
    return format ? `${qualityClassLabels[first as AudioClass]} · ${formatLabel(format)}` : qualityClassLabels[first as AudioClass];
  return formatLabel(value);
}

export type QualityFacetGroup = {
  value: AudioClass; label: string; count: number;
  formats: { value: string; format: string; label: string; count: number }[];
};

/** Classes with records or a selection, each with its formats by count. */
export function qualityFacetGroups(counts: Readonly<Record<string, number>> | undefined, selected: readonly string[]): QualityFacetGroup[] {
  return qualityClasses.flatMap(value => {
    const formats = new Map<string, number>();
    for (const [key, count] of Object.entries(counts ?? {}))
      if (key.startsWith(value + ".")) formats.set(key.slice(value.length + 1), count);
    for (const key of selected)
      if (key.startsWith(value + ".") && !formats.has(key.slice(value.length + 1))) formats.set(key.slice(value.length + 1), 0);
    const count = counts?.[value] ?? 0;
    if (!count && !formats.size && !selected.includes(value)) return [];
    return [{ value, label: qualityClassLabels[value], count,
      formats: [...formats].sort((a, b) => b[1] - a[1] || formatLabel(a[0]).localeCompare(formatLabel(b[0])))
        .map(([format, n]) => ({ value: `${value}.${format}`, format, label: formatLabel(format), count: n })) }];
  });
}

/** A chosen class covers all its formats; unchecking one of them keeps the remaining formats. */
export function toggleQuality(selected: readonly string[], value: string, group: QualityFacetGroup): string[] {
  const next = new Set(selected);
  if (value === group.value) {
    const on = next.has(value);
    for (const format of group.formats) next.delete(format.value);
    if (on) next.delete(value); else next.add(value);
  } else if (next.has(group.value)) {
    next.delete(group.value);
    for (const format of group.formats) if (format.value !== value) next.add(format.value);
  } else if (next.has(value)) {
    next.delete(value);
  } else {
    next.add(value);
    if (group.formats.every(format => next.has(format.value))) {
      for (const format of group.formats) next.delete(format.value);
      next.add(group.value);
    }
  }
  return [...next];
}

export function qualityChecked(selected: readonly string[], value: string) {
  return selected.includes(value) || selected.includes(value.split(".")[0]!);
}

/** Does a quality class/format match the filter values (OR)? Used offline. */
export function qualityMatches(filter: readonly string[], quality: { class?: string; format?: string } | null | undefined) {
  if (!filter.length) return true;
  if (!quality?.class) return false;
  const format = (quality.format ?? "").toLowerCase();
  return filter.some(value => {
    const [first, second] = value.split(".");
    if ((qualityClasses as readonly string[]).includes(first!)) return quality.class === first && (!second || second === format);
    return first === format;
  });
}
