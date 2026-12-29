import { describe, expect, it } from "vitest";
import { bounds, faceOnPage, overlaps, pageSide } from "../book/geometry";
import { DEFAULT_PRINT, FORMATS, newBook } from "../book/presets";
import { bookSchema } from "../book/schema";
import type { Asset, Page, PhotoElement } from "../book/types";
import { STYLES } from "../design/styles";
import { preflight } from "../export/preflight";
import { averagePerPage, collage, fillRhythm, type Variety } from "./rhythm";
import { autoLayout } from "./solver";

let n = 0;
const makeId = () => `r${n++}`;
const asset = (i: number): Asset => ({
  id: `00000003-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `${i}.jpg`, mime: "image/jpeg", width: i % 4 === 1 ? 4000 : 6000, height: i % 4 === 1 ? 6000 : 4000,
  takenAt: new Date(Date.UTC(2026, 6, 1 + Math.floor(i / 12), 9, i % 12)).toISOString(), place: null, description: null, favorite: i % 9 === 0, rating: null,
  people: [], tags: [], duplicateId: null, camera: null, faces: i % 3 ? [{ x: 0.3, y: 0.25, w: 0.14, h: 0.2, name: null }] : [],
});
const photos = Array.from({ length: 90 }, (_, i) => asset(i));
const run = (variety: Variety, pageCount: number, list = photos, print = DEFAULT_PRINT) => {
  const book = newBook(print, pageCount, makeId);
  const pages = [...book.pages];
  const { omitted } = fillRhythm({ pages: book.pages, photos: list, print, style: STYLES[1].value, title: "T", makeId, variety }, pages, pages.map((_, i) => i), list);
  return { omitted, pages, book: bookSchema.parse({ ...book, pages, assets: Object.fromEntries(list.map((a) => [a.id, a])) }) };
};
const photosOn = (p: Page) => p.elements.filter((e): e is PhotoElement => e.type === "photo");
const kind = (p: Page) => {
  const list = photosOn(p);
  if (list.some((e) => e.across === "below")) return "pano";
  if (list.some((e) => e.polaroid)) return "collage";
  if (list.length === 1 && list[0].x < 0 && list[0].y < 0) return "hero";
  if (list.length > 1 && list.every((e) => e.x <= 0 || e.y <= 0 || e.x + e.w >= DEFAULT_PRINT.width)) return "mosaic";
  return list.length ? "grid" : "empty";
};

describe("Abwechslungsreiche Anordnung", () => {
  it.each(["varied", "creative"] as const)("%s mischt große Bilder, Mosaike, Collagen und Panoramen und nutzt jedes Foto einmal", (variety) => {
    const r = run(variety, 32);
    const kinds = new Set(r.pages.map(kind));
    for (const k of ["hero", "mosaic", "collage", "pano"]) expect(kinds).toContain(k);
    const used = r.pages.flatMap((p) => photosOn(p).map((e) => e.assetId));
    expect(new Set(used).size).toBe(used.length);
    expect(used.length).toBe(90);
    expect(r.omitted).toBe(0);
    // Ein Panorama liegt links und lässt die rechte Seite frei.
    r.pages.forEach((p, i) => { if (kind(p) === "pano") expect([pageSide(i), r.pages[i + 1].elements.length]).toEqual(["left", 0]); });
    expect(preflight(r.book, () => null).filter((x) => ["face-trim", "bleed", "missing", "dpi"].includes(x.code))).toEqual([]);
  });

  it("lässt bei Platzmangel die großen Bilder weg, nicht die Fotos", () => {
    for (const variety of ["varied", "creative"] as const)
      for (const pages of [12, 14, 16, 18, 20]) {
        const r = run(variety, pages);
        expect([variety, pages, r.omitted, r.pages.flatMap(photosOn).length]).toEqual([variety, pages, 0, 90]);
      }
  });

  it("verdeckt in keiner Collage ein Gesicht, in jedem Format", () => {
    let built = 0;
    for (const f of FORMATS) for (const count of [3, 4, 5, 6]) for (const from of [0, 1, 2]) {
      const print = { ...DEFAULT_PRINT, width: f.width, height: f.height };
      const list = photos.slice(from, from + count);
      const out = collage({ pages: newBook(print, 2, makeId).pages, photos: list, print, style: STYLES[0].value, title: "T", makeId }, 1, list);
      if (!out) continue;
      built++;
      out.forEach((el, i) => {
        for (const face of list[i].faces!) {
          const on = faceOnPage(face, list[i], el);
          expect(on && out.slice(i + 1).some((above) => overlaps(on, bounds(above)))).toBeFalsy();
        }
        const b = bounds(el);
        expect(b.x >= -0.1 && b.y >= -0.1 && b.x + b.w <= f.width + 0.1 && b.y + b.h <= f.height + 0.1).toBe(true);
      });
    }
    // Fast alle Fälle gelingen, sonst wäre die Collage praktisch abgeschaltet.
    expect(built).toBeGreaterThan(FORMATS.length * 4 * 3 * 0.8);
  });

  it("bleibt in der ruhigen Stufe bei der bisherigen Anordnung", () => {
    const book = newBook(DEFAULT_PRINT, 12, makeId);
    let id = 0;
    const make = () => `s${id++}`;
    const calm = autoLayout({ pages: book.pages, photos: photos.slice(0, 40), print: DEFAULT_PRINT, style: STYLES[0].value, title: "T", makeId: make });
    expect(calm.pages.slice(1).every((p) => ["grid", "empty"].includes(kind(p)))).toBe(true);
  });

  it("rechnet für große Bilder weniger Fotos je Seite", () => {
    expect(averagePerPage("calm", 4)).toBe(4);
    expect(averagePerPage("varied", 4)).toBeLessThan(3);
  });
});
