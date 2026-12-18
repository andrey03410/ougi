// Design tokens of Hibiki's «Тихий звук» (hibiki/.ai/design/README.md), adapted for native.
export const colors = {
  ink: "#0b0a0f",
  bg: "#0f0e14",
  bgRaised: "#14121b",
  pop: "#1b1924",
  s1: "rgba(255,255,255,0.035)",
  s2: "rgba(255,255,255,0.06)",
  s3: "rgba(255,255,255,0.09)",
  line: "rgba(255,255,255,0.07)",
  line2: "rgba(255,255,255,0.12)",
  text: "#f2f0f7",
  text2: "#b7b3c6",
  text3: "#7c788e",
  text4: "#575366",
  accent: "#b9a4ff",
  accent2: "#d6c9ff",
  accentInk: "#160f2b",
  danger: "#ff7a8a",
  ok: "#7fd6b9",
  warn: "#f2c66d",
  amb: "#8d74e8",
} as const;

export const groupColors = {
  source: "#b9a4ff",
  artist: "#f4a8c3",
  genre: "#7fd6b9",
  mood: "#f2c66d",
  extra: "#8fb5ff",
  performance: "#cfc8e6",
} as const;

export const radius = { xs: 6, sm: 9, md: 12, lg: 18, xl: 24, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const touch = 44;

export const fonts = {
  regular: "Onest_400Regular",
  medium: "Onest_500Medium",
  semibold: "Onest_600SemiBold",
  bold: "Onest_700Bold",
  display: "Manrope_800ExtraBold",
} as const;

export const type = {
  hero: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 20, lineHeight: 26, color: colors.text },
  heading: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.text2 },
  caption: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, color: colors.text3, letterSpacing: 0.4 },
} as const;

/** Mixes a hex color with transparency, like color-mix(in oklab, c N%, transparent). */
export function alpha(hex: string, value: number): string {
  const n = hex.replace("#", "");
  const full = n.length === 3 ? n.split("").map(c => c + c).join("") : n;
  const r = parseInt(full.slice(0, 2), 16), g = parseInt(full.slice(2, 4), 16), b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${value})`;
}
