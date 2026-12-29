import { describe, expect, it } from "vitest";
import { describePhoto } from "../ai/plan";
import { preflight } from "../export/preflight";
import { applyTemplate, candidates, smartCrop } from "../layout/solver";
import { TEMPLATES } from "../layout/templates";
import { avoidBlocked, leftOut } from "./blocked";
import { cropRect, faceOnPage } from "./geometry";
import { DEFAULT_PRINT, FORMATS, newBook } from "./presets";
import type { Asset, Face, PhotoElement } from "./types";

const ME = "00000006-0000-4000-8000-000000000001", THEM = "00000006-0000-4000-8000-000000000002";
const face = (x: number, person: string | undefined = THEM, name: string | null = null): Face => ({ x, y: 0.3, w: 0.1, h: 0.14, name, ...(person ? { person } : {}) });
const asset = (faces: Face[], extra: Partial<Asset> = {}): Asset => ({
  id: "00000000-0000-4000-8000-000000000001", name: "a.jpg", mime: "image/jpeg", width: 4500, height: 3000, takenAt: "2026-06-01T10:00:00.000Z",
  place: null, description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null, faces, ...extra,
});
const one = (a: Asset) => avoidBlocked([a], [ME])[0];
const pair = () => one(asset([face(0.2, ME, "Ex"), face(0.65, THEM, "Ada")], { people: ["Ex", "Ada"] }));

describe("Gesperrte Personen", () => {
  it("lässt Fotos ohne sie und Gruppen ab drei Gesichtern, wie sie sind", () => {
    const other = asset([face(0.2), face(0.6)]), group = asset([face(0.1, ME), face(0.4), face(0.7, undefined)]);
    expect(avoidBlocked([other, group], [ME])).toEqual([other, group]);
    expect(avoidBlocked([other, group], [ME]).every((a) => !a.avoid)).toBe(true);
  });
  it("lässt ein Foto weg, auf dem sie allein ist oder sich nicht sauber abschneiden lässt", () => {
    expect(leftOut(one(asset([face(0.4, ME)])))).toBe(true);
    expect(leftOut(one(asset([face(0.4, ME), face(0.52)])))).toBe(true);
    expect(leftOut(one(asset([face(0.2, ME), face(0.7, ME)])))).toBe(true);
  });
  it("lässt sich jederzeit neu berechnen", () => {
    const a = pair();
    expect(avoidBlocked([a], [ME])[0]).toEqual(a);
    expect(avoidBlocked([a], [])[0].avoid).toBeUndefined();
  });
  it("schneidet sie in jedem Format aus und behält die andere Person ganz", () => {
    const a = pair();
    for (const f of FORMATS) for (const frame of [{ w: f.width, h: f.height }, { w: f.width, h: f.height / 4 }, { w: f.width / 4, h: f.height }]) {
      const c = cropRect(a, frame, smartCrop(a, frame));
      expect(c.x).toBeGreaterThanOrEqual(0.4 - 1e-9);
      expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9);
    }
    for (const t of TEMPLATES.filter((x) => x.photos === 1)) {
      const el = applyTemplate({ template: t, photos: [a], print: DEFAULT_PRINT, side: "left", makeId: () => "x" }).elements[0] as PhotoElement;
      expect(faceOnPage(a.faces![0], a, el)).toBeNull();
    }
  });
  it("warnt, wenn sie doch zu sehen ist, und hält Weggelassenes aus der Automatik", () => {
    const a = pair(), book = newBook(DEFAULT_PRINT, 2, () => "p");
    const el = applyTemplate({ template: TEMPLATES[0], photos: [a], print: DEFAULT_PRINT, side: "right", makeId: () => "x" }).elements[0] as PhotoElement;
    const codes = (crop: PhotoElement["crop"]) => preflight({ ...book, assets: { [a.id]: a }, pages: [{ ...book.pages[0], elements: [{ ...el, crop }] }, book.pages[1]] }, () => null).map((i) => i.code);
    expect(codes(el.crop)).not.toContain("blocked");
    expect(codes({ cx: 0.5, cy: 0.5, zoom: 1 })).toContain("blocked");
    expect(candidates({ pages: book.pages, photos: [one(asset([face(0.4, ME)]))], print: DEFAULT_PRINT })).toMatchObject({ photos: [], duplicates: 0 });
  });
  it("nennt Claude weder ihren Namen noch ihr Gesicht", () => {
    expect(describePhoto(pair(), "f1", { names: true, images: false }, [])).toMatchObject({ personen: ["Ada"], gesichter: 1, format: "hoch 0.90" });
  });
});
