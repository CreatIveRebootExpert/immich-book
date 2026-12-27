import { describe, expect, it } from "vitest";
import { STYLES } from "../design/styles";
import { bleedRect, contains, distance, faceOnPage, gutterRect, overlaps, pageSide, safeRect } from "../book/geometry";
import { DEFAULT_PRINT, FORMATS, newBook } from "../book/presets";
import { pageSchema } from "../book/schema";
import type { Asset, PhotoElement } from "../book/types";
import { applyTemplate, autoLayout, chunkByTime, withoutDuplicates } from "./solver";
import { TEMPLATES } from "./templates";

let n = 0;
const makeId = () => `id${n++}`;
export const asset = (i: number, extra: Partial<Asset> = {}): Asset => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `f${i}.jpg`, mime: "image/jpeg", width: i % 3 ? 6000 : 4000, height: i % 3 ? 4000 : 6000,
  takenAt: new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 7), 9, i)).toISOString(), place: null, description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null, ...extra,
});
const range = (k: number) => Array.from({ length: k }, (_, i) => asset(i));

describe("Vorlagen", () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))("%s hält Ränder und Abstände in jedem Format ein", (_id, template) => {
    for (const f of FORMATS)
      for (const side of ["left", "right"] as const) {
        const print = { ...DEFAULT_PRINT, width: f.width, height: f.height };
        const { elements } = applyTemplate({ template, photos: range(template.photos), print, side, makeId, title: "Titel", caption: "Bildtext" });
        const area = template.area === "bleed" ? bleedRect(print) : safeRect(print, side);
        for (const e of elements) expect(contains({ x: area.x - 0.02, y: area.y - 0.02, w: area.w + 0.04, h: area.h + 0.04 }, e)).toBe(true);
        for (let i = 0; i < elements.length; i++) for (let j = i + 1; j < elements.length; j++) expect(distance(elements[i], elements[j])).toBeGreaterThanOrEqual(print.minGap - 0.03);
        pageSchema.parse({ id: "p", background: { type: "color", color: "#ffffff" }, elements });
      }
  });
  it.each(TEMPLATES.filter((t) => t.rows).map((t) => [t.id, t] as const))("%s beschneidet nichts", (_id, template) => {
    const photos = range(template.photos);
    for (const e of applyTemplate({ template, photos, print: DEFAULT_PRINT, side: "left", makeId }).elements as PhotoElement[]) {
      const a = photos.find((p) => p.id === e.assetId)!;
      expect(Math.abs(e.w / e.h / (a.width / a.height) - 1)).toBeLessThan(0.005);
    }
  });
  it("hält ein Gesicht am Bildrand aus der Falzzone", () => {
    const a = asset(1, { faces: [{ x: 0.4, y: 0.4, w: 0.12, h: 0.16, name: null }] });
    const [el] = applyTemplate({ template: TEMPLATES[0], photos: [a], print: DEFAULT_PRINT, side: "right", makeId }).elements as PhotoElement[];
    const on = faceOnPage(a.faces![0], a, el)!;
    expect(overlaps(on, gutterRect(DEFAULT_PRINT, "right"))).toBe(false);
  });
});

describe("Automatik", () => {
  it("schneidet an der großen Zeitlücke", () => {
    const list = [0, 1, 2, 3, 4].map((i) => asset(i, { takenAt: new Date(Date.UTC(2026, 0, i < 3 ? 1 : 20, 9, i)).toISOString() }));
    expect(chunkByTime(list, 2).map((c) => c.length)).toEqual([3, 2]);
  });
  it("verwendet jedes Foto höchstens einmal und lässt gesperrte Seiten in Ruhe", () => {
    const book = newBook(DEFAULT_PRINT, 12, makeId);
    const first = autoLayout({ pages: book.pages, photos: range(40), print: DEFAULT_PRINT, style: STYLES[0].value, title: "Test", makeId });
    const pages = first.pages.map((p, i) => ({ ...p, locked: i === 3 }));
    const again = autoLayout({ pages, photos: range(40), print: DEFAULT_PRINT, style: STYLES[0].value, title: "Test", makeId });
    expect(again.pages[3]).toBe(pages[3]);
    const used = again.pages.flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" ? [e.assetId] : [])));
    expect(new Set(used).size).toBe(used.length);
    expect(used.length + again.omitted).toBe(40);
  });
  it("dünnt gleichmäßig aus, wenn der Platz nicht reicht", () => {
    const r = autoLayout({ pages: newBook(DEFAULT_PRINT, 4, makeId).pages, photos: range(100), print: DEFAULT_PRINT, style: STYLES[0].value, title: "T", makeId });
    expect(r.omitted).toBe(100 - 1 - 27);
  });
  it("behält aus einer Duplikatgruppe den Favoriten", () => {
    const g = "g";
    expect(withoutDuplicates([asset(1, { duplicateId: g }), asset(2, { duplicateId: g, favorite: true }), asset(3)]).map((a) => a.name)).toEqual(["f2.jpg", "f3.jpg"]);
  });
  it("legt Seite 1 rechts an", () => expect([0, 1, 2].map(pageSide)).toEqual(["right", "left", "right"]));
});
