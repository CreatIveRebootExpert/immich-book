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

/**
 * Vorgaben von Druckereien. Die Bundstärke (`spine`) hängt von Seitenzahl und Papier ab und bleibt deshalb offen.
 * `profile` erkennt das verlangte Farbprofil am Namen, die Datei selbst lädt jeder Nutzer hoch.
 */
export const PRINT_TEMPLATES: { id: string; name: string; note: string; profile: RegExp; profileName: string; value: Omit<PrintSettings, "iccProfileId" | "minGap"> }[] = [
  {
    id: "wmd-hardcover-a4h", name: "WirmachenDruck: Hardcover A4 hoch, gerader Rücken",
    note: "Innenseiten 216 × 303 mm als Einzelseiten, Umschlag 460 + B × 332 mm als ein Bogen, beides mit Beschnitt. Beim Export keine Schnittmarken wählen.",
    profile: /iso ?coated.?v2.?300/i, profileName: "ISO Coated v2 300% (ECI)",
    // Bindezone 7 mm plus 5 mm Sicherheitsabstand ergeben innen 12 mm.
    value: { width: 210, height: 297, bleed: 3, safe: 5, gutter: 12, targetDpi: 300, minDpi: 180, colorMode: "cmyk", pageMultiple: 2, cover: { width: 215, height: 302, bleed: 15, safe: 5, gutter: 12, spine: 0, spineText: "", spineColor: null } },
  },
];

export const DEFAULT_PRINT: PrintSettings = {
  width: 210, height: 210, bleed: 3, safe: 8, gutter: 12, minGap: 4, targetDpi: 300, minDpi: 180, colorMode: "srgb", iccProfileId: null, pageMultiple: 2, cover: null,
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

/** `pageCount` zählt Innenseiten, ein eigener Umschlag kommt hinzu. */
export const newBook = (print: PrintSettings, pageCount: number, makeId: () => string): Book => ({
  version: 1, print, assets: {}, style: sizedStyle(STYLES[0].value, print), pages: Array.from({ length: pageCount + (print.cover ? 2 : 0) }, () => emptyPage(makeId())),
});
