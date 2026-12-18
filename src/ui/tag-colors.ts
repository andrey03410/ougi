// Mirrors hibiki/apps/web/src/design/tag-colors.ts.
import { groupColors } from "./theme";

export type ColorGroup = keyof typeof groupColors;
export const DEFAULT_TAG_COLOR = "#b8a5ff";
const moodColors: Record<string, string> = {
  "спокойная": "#7cc6f2", "эпичная": "#ff9a62", "радостная": "#ffd36b", "быстрая": "#ff6f9b",
  "мрачная": "#9a8cc2", "драматичная": "#ef6b7d", "лиричная": "#f6add0", "загадочная": "#a493ff",
  "меланхоличная": "#7f9fcf", "агрессивная": "#e5574a", "грустная": "#7f9fcf", "романтичная": "#f6add0",
  "напряжённая": "#ef6b7d", "напряженная": "#ef6b7d",
};
const moodFallback = ["#7cc6f2", "#ff9a62", "#ffd36b", "#ff6f9b", "#a493ff", "#7fd6b9", "#f6add0", "#8fb5ff"];

export function hash(value: string) {
  let h = 0;
  for (const ch of value) h = (h * 31 + ch.codePointAt(0)!) | 0;
  return Math.abs(h);
}

export function tagColor(tag: { name: string; color?: string | null; group?: string | null }): string {
  const own = tag.color?.toLowerCase();
  if (own && /^#[0-9a-f]{6}$/.test(own) && own !== DEFAULT_TAG_COLOR) return own;
  const group = (tag.group ?? "extra") as ColorGroup;
  if (group !== "mood") return groupColors[group] ?? groupColors.extra;
  const key = tag.name.trim().toLocaleLowerCase("ru");
  return moodColors[key] ?? moodFallback[hash(key) % moodFallback.length]!;
}

function hsl(h: number, s: number, l: number) {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map(x => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Deterministic two-stop gradient and monogram for covers without artwork. */
export function generativeCover(seed: string): { colors: [string, string]; monogram: string } {
  const h = hash(seed);
  const a = h % 360, b = (a + 40 + ((h >> 8) % 80)) % 360;
  const words = seed.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  const monogram = (words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? "♪").slice(0, 2)).toLocaleUpperCase("ru");
  return { colors: [hsl(a, 55, 46), hsl(b, 60, 28)], monogram };
}
