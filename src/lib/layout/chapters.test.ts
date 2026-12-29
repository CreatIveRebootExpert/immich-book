import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRINT, FORMATS, newBook } from "../book/presets";
import { bookSchema } from "../book/schema";
import type { Asset, Page } from "../book/types";
import { fontFiles } from "../fonts/catalog";
import { metricsFrom } from "../fonts/metrics";
import { sizedStyle, STYLES } from "../design/styles";
import type { Metrics } from "../render/text";
import { arrangeBook, dateRange, detectChapters, sharePages } from "./chapters";

let n = 0;
const makeId = () => `c${n++}`;
const at = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 6, day, hour, minute)).toISOString();
const asset = (i: number, takenAt: string, place: string | null = "Husum, Deutschland", extra: Partial<Asset> = {}): Asset => ({
  id: `00000002-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `${i}.jpg`, mime: "image/jpeg", width: i % 3 ? 4000 : 3000, height: i % 3 ? 3000 : 4000,
  takenAt, place, description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null, faces: [], ...extra,
});
/** Je Tag `perDay` Fotos im Minutenabstand */
const trip = (days: number, perDay: number, place: (day: number) => string = () => "Husum, Deutschland") =>
  Array.from({ length: days * perDay }, (_, i) => asset(i, at(1 + Math.floor(i / perDay), 10, i % perDay), place(Math.floor(i / perDay))));
const cache = new Map<string, Metrics>();
const metrics = (f: string, b: boolean, i: boolean) => {
  const key = `${f}${b}${i}`;
  if (!cache.has(key)) cache.set(key, metricsFrom(fontFiles(f, b, i)!.map((x) => readFileSync(`public${x.path}`))));
  return cache.get(key)!;
};
const arrange = (pages: Page[], photos: Asset[], more: Partial<Parameters<typeof arrangeBook>[0]> = {}) =>
  arrangeBook({ pages, photos, print: DEFAULT_PRINT, style: STYLES[0].value, title: "Sommer", makeId, ...more });
const photoIds = (pages: Page[]) => pages.flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" ? [e.assetId] : [])));
const texts = (p: Page) => p.elements.flatMap((e) => (e.type === "text" ? [e.text] : []));

describe("Kapitel erkennen", () => {
  it("trennt an langen Pausen und bei Ortswechsel, nicht an kurzen", () => {
    const list = [
      ...Array.from({ length: 6 }, (_, i) => asset(i, at(1, 9, i))),
      ...Array.from({ length: 6 }, (_, i) => asset(10 + i, at(1, 12, i))),
      ...Array.from({ length: 6 }, (_, i) => asset(20 + i, at(1, 14, i), "Westerland, Deutschland")),
      ...Array.from({ length: 6 }, (_, i) => asset(30 + i, at(2, 14, i), "Westerland, Deutschland")),
    ];
    expect(detectChapters(list, 9).map((c) => c.length)).toEqual([12, 6, 6]);
  });
  it("hält Mindestgröße und Höchstzahl ein und verliert kein Foto", () => {
    const list = [...trip(5, 8), asset(90, at(9, 10)), asset(91, at(9, 11))];
    for (const max of [0, 1, 3, 20]) {
      const groups = detectChapters(list, max);
      expect(groups.flat()).toEqual(list);
      expect(groups.length).toBeLessThanOrEqual(Math.max(1, max));
      expect(groups.every((g) => g.length >= 5)).toBe(true);
    }
  });
  it("verteilt Seiten nach Fotozahl und gibt keinem Kapitel mehr Seiten als Fotos", () => {
    expect(sharePages([30, 10], 8)).toEqual([6, 2]);
    expect(sharePages([2, 0, 5], 20)).toEqual([2, 0, 5]);
  });
  it("schreibt Zeiträume ohne schmale Leerzeichen", () => {
    expect(dateRange(trip(3, 1))).toBe("1.–3. Juli 2026");
  });
});

describe("Buch mit Kapiteln", () => {
  const photos = trip(3, 20, (d) => ["Husum, Deutschland", "Westerland, Deutschland", "Husum, Deutschland"][d]);
  const open = () => newBook(DEFAULT_PRINT, 16, makeId).pages;

  it("beginnt jedes Kapitel mit Datum, Ort und zwei Fotos und nutzt jedes Foto höchstens einmal", () => {
    const r = arrange(open(), photos);
    // Ein Foto des ersten Tags steht auf der Titelseite.
    expect(r.chapters.map((c) => [c.title, c.overline, c.assets.length])).toEqual([["Husum", "1. Juli 2026", 19], ["Westerland", "2. Juli 2026", 20], ["Husum", "3. Juli 2026", 20]]);
    for (const c of r.chapters) {
      expect(texts(r.pages[c.page])).toEqual([c.overline.toLocaleUpperCase("de"), c.title]);
      expect(photoIds([r.pages[c.page]])).toHaveLength(2);
    }
    const used = photoIds(r.pages);
    expect(new Set(used).size).toBe(used.length);
    expect(used.length + r.omitted).toBe(60);
    bookSchema.parse({ ...newBook(DEFAULT_PRINT, 16, makeId), pages: r.pages });
  });

  it("ändert mit Texten nur die Kapitelseiten, nicht die Aufteilung", () => {
    const plain = arrange(open(), photos);
    const written = arrange(open(), photos, { texts: { [plain.chapters[1].id]: { title: "An den Strand", body: "Ein langer Tag am Wasser." } } });
    expect(written.pages.map((p) => photoIds([p]))).toEqual(plain.pages.map((p) => photoIds([p])));
    expect(texts(written.pages[plain.chapters[1].page])).toEqual(["2. JULI 2026", "An den Strand", "Ein langer Tag am Wasser."]);
  });

  it("lässt gesperrte Seiten und ihre Fotos in Ruhe", () => {
    const pages = arrange(open(), photos).pages.map((p, i) => ({ ...p, locked: i === 2 }));
    const again = arrange(pages, photos);
    expect(again.pages[2]).toBe(pages[2]);
    const used = photoIds(again.pages);
    expect(new Set(used).size).toBe(used.length);
  });

  it("setzt kein zu kleines Foto groß auf eine Kapitelseite", () => {
    // Ohne die Auflösung wären die kleinen Favoriten die erste Wahl.
    const list = photos.map((p, i) => (i % 20 === 0 ? { ...p, width: 900, height: 600, favorite: true } : p));
    const r = arrange(open(), list);
    for (const c of r.chapters) {
      const big = r.pages[c.page].elements.find((e) => e.type === "photo")!;
      expect(big.type === "photo" && list.find((p) => p.id === big.assetId)!.width).toBeGreaterThan(900);
    }
  });

  it("legt ohne Kapitel nur die gewählte Titelseite an", () => {
    const r = arrange(open(), trip(1, 20), { cover: { design: "title-photo", overline: "Sommer 2026", subtitle: "Am Meer" } });
    expect(r.chapters).toEqual([]);
    expect(texts(r.pages[0])).toEqual(["SOMMER 2026", "Sommer", "Am Meer"]);
    expect(new Set(photoIds(r.pages)).size).toBe(20);
    expect(arrange(open(), photos, { chapters: false }).chapters).toEqual([]);
  });

  it("bringt einen Kapiteltext von 280 Zeichen in jedem Stil und Format unter", () => {
    const body = "Am Morgen lag noch Nebel über dem Watt, gegen Mittag kam die Sonne durch. ".repeat(4).slice(0, 280);
    const tight: string[] = [];
    for (const { name, value } of STYLES) for (const f of FORMATS) {
      const print = { ...DEFAULT_PRINT, width: f.width, height: f.height };
      const texts = Object.fromEntries(arrange(newBook(print, 16, makeId).pages, photos, { print }).chapters.map((c) => [c.id, { body }]));
      const r = arrange(newBook(print, 16, makeId).pages, photos, { print, style: sizedStyle(value, print), metrics, texts });
      if (r.tight.length) tight.push(`${name} ${f.id}`);
    }
    expect(tight).toEqual([]);
  });
});
