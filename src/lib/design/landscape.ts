import type { BookStyle } from "../book/types";
import { luminance } from "./color";

export const LANDS = ["sea", "shore", "land", "forest", "desert", "mountain", "ice"] as const;
export type LandColors = Record<(typeof LANDS)[number], string>;

const DAY: LandColors = { sea: "#a3cbdf", shore: "#6fa3bd", land: "#d3dfb0", forest: "#8fb184", desert: "#efdba0", mountain: "#b9b3a8", ice: "#ffffff" };
const NIGHT: LandColors = { sea: "#1f4a70", shore: "#4d7fa3", land: "#4a6148", forest: "#2c4a38", desert: "#80693f", mountain: "#6d6c74", ice: "#aab4c4" };

const mix = (a: string, b: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;

/** Landschaftsfarben im Ton des Buchstils: natürliche Farben, zum Papier und zur Zierfarbe hin gemischt */
export function landColors({ colors }: Pick<BookStyle, "colors">): LandColors {
  const base = luminance(colors.paper) < 0.35 ? NIGHT : DAY;
  return Object.fromEntries(LANDS.map((k) => [k, mix(mix(base[k], colors.ornament, k === "ice" ? 0 : 0.14), colors.paper, 0.22)])) as LandColors;
}
