import { sizedStyle, STYLES } from "../design/styles";
import type { Background, Book, Page, PrintSettings } from "./types";

export const FORMATS = [
  { id: "a4h", name: "A4 hoch", width: 210, height: 297 },
  { id: "a4q", name: "A4 quer", width: 297, height: 210 },
  { id: "a5h", name: "A5 hoch", width: 148, height: 210 },
  { id: "a5q", name: "A5 quer", width: 210, height: 148 },
  { id: "q21", name: "Quadrat 21 × 21 cm", width: 210, height: 210 },
  { id: "q30", name: "Quadrat 30 × 30 cm", width: 300, height: 300 },
  { id: "xl", name: "Groß 28 × 36 cm hoch", width: 280, height: 360 },
] as const;

export const DEFAULT_PRINT: PrintSettings = {
  width: 210, height: 210, bleed: 3, safe: 8, gutter: 12, minGap: 4, targetDpi: 300, minDpi: 180, colorMode: "srgb", iccProfileId: null, pageMultiple: 2,
};

export const WHITE: Background = { type: "color", color: "#ffffff" };

const c = (color: string): Background => ({ type: "color", color });
const g = (from: string, to: string, angle: number): Background => ({ type: "gradient", from, to, angle });
const p = (pattern: Extract<Background, { type: "pattern" }>["pattern"], fg: string, bg: string, scale = 1): Background => ({ type: "pattern", pattern, fg, bg, scale });

export const BACKGROUNDS: { id: string; name: string; value: Background }[] = [
  { id: "weiss", name: "Weiß", value: c("#ffffff") },
  { id: "elfenbein", name: "Elfenbein", value: c("#f8f4e9") },
  { id: "nebel", name: "Nebel", value: c("#e6e9ec") },
  { id: "salbei", name: "Salbei", value: c("#c9d3c0") },
  { id: "rose", name: "Altrosa", value: c("#e8d0cd") },
  { id: "nacht", name: "Nachtblau", value: c("#1f2a3c") },
  { id: "schwarz", name: "Schwarz", value: c("#121212") },
  { id: "morgenrot", name: "Morgenrot", value: g("#fbe3d6", "#f3b9a6", 160) },
  { id: "meer", name: "Meer", value: g("#dcecef", "#7fb0bd", 180) },
  { id: "wiese", name: "Wiese", value: g("#f2f4da", "#a9c08a", 170) },
  { id: "daemmerung", name: "Dämmerung", value: g("#4b5576", "#d99a8b", 180) },
  { id: "sand", name: "Sand", value: g("#fbf6ea", "#e2d1ae", 135) },
  { id: "punkte", name: "Punkte", value: p("dots", "#d9cfc0", "#fbf8f2") },
  { id: "streifen", name: "Streifen", value: p("stripes", "#e9edf0", "#ffffff") },
  { id: "karo", name: "Karopapier", value: p("grid", "#cfdbe3", "#ffffff") },
  { id: "schraeg", name: "Schrägstreifen", value: p("diagonal", "#f0dcd6", "#fdf7f4") },
  { id: "wellen", name: "Wellen", value: p("waves", "#a9c9d3", "#eef6f8") },
  { id: "konfetti", name: "Konfetti", value: p("confetti", "#e0a96d", "#fffaf2") },
  { id: "kreuze", name: "Kreuze", value: p("crosses", "#b9c3b0", "#f5f7f1") },
  { id: "schuppen", name: "Schuppen", value: p("scales", "#c6d6d2", "#f3f8f7") },
  { id: "dreiecke", name: "Dreiecke", value: p("triangles", "#e4ddeb", "#faf8fc") },
  { id: "notiz", name: "Notizpapier", value: p("lines", "#c5d3e2", "#fdfcf6") },
];

export const emptyPage = (id: string): Page => ({ id, background: WHITE, elements: [], locked: false });

export const newBook = (print: PrintSettings, pageCount: number, makeId: () => string): Book => ({
  version: 1, print, assets: {}, style: sizedStyle(STYLES[0].value, print), pages: Array.from({ length: pageCount }, () => emptyPage(makeId())),
});
