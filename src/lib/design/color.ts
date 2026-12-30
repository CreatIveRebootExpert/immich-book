import type { Background } from "../book/types";

export const luminance = (hex: string) => [1, 3, 5].reduce((s, at, i) => s + (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][i], 0);
/** Farbe zwischen a (t = 0) und b (t = 1) */
export const mix = (a: string, b: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const lightness = (bg: Background) => {
  const list = bg.type === "color" ? [bg.color] : bg.type === "gradient" ? [bg.from, bg.to] : bg.type === "pattern" ? [bg.bg] : [bg.tint];
  return list.reduce((s, c) => s + luminance(c), 0) / list.length;
};
/** Schwarz oder Weiß, je nachdem, was sich vom Hintergrund besser abhebt */
export const readable = (bg: Background): string => (lightness(bg) > 0.2 ? "#000000" : "#ffffff");
/** Die gewünschte Farbe, solange sie sich vom Hintergrund abhebt, sonst Schwarz oder Weiß */
export const legible = (color: string, bg: Background) => (contrast(luminance(color), lightness(bg)) >= 2.6 ? color : readable(bg));
