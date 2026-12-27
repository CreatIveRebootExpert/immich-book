import { describe, expect, it } from "vitest";
import { DEFAULT_PRINT, newBook } from "../book/presets";
import type { Asset, Book } from "../book/types";
import { preflight } from "../export/preflight";
import { arrange, changePages, editElements, fillPages, finish, setBackground, setPrint } from "./edits";

let n = 0;
const makeId = () => `id${n++}`;
const photo = (i: number): Asset => ({ id: `00000001-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `IMG_${i}.JPG`, width: i % 3 ? 6000 : 4000, height: i % 3 ? 4000 : 6000, takenAt: `2026-06-0${1 + (i % 8)}T10:00:00Z`, mime: "image/jpeg", place: null, camera: null, description: null, people: [], faces: [], tags: [], rating: null, favorite: false, duplicateId: null });
const photos = Array.from({ length: 30 }, (_, i) => photo(i));
const asset = (k: string) => photos[Number(k)];
const make = (pages = 6): Book => ({ ...newBook(DEFAULT_PRINT, pages, makeId), assets: Object.fromEntries(photos.map((p) => [p.id, p])) });

describe("Werkzeuge für Agenten", () => {
  it("füllt Seiten ohne Verstoß gegen Mindestabstände und lehnt Wiederholungen ab", () => {
    const list = [1, 2, 3, 4, 5].map((c, i) => ({ page: i + 1, photos: Array.from({ length: c }, (_, k) => String(i * 5 + k)) }));
    const book = finish(make(), fillPages(make(), list, asset, makeId, false));
    expect(preflight(book, () => null).filter((i) => ["gap", "bleed", "text-safe"].includes(i.code))).toEqual([]);
    expect(Object.keys(book.assets)).toHaveLength(15);
    expect(() => fillPages(book, [{ page: 6, photos: ["0"] }], asset, makeId, false)).toThrow("liegt schon auf Seite 1");
    expect(() => fillPages(book, [{ page: 6, photos: ["28", "28"] }], asset, makeId, false)).toThrow("liegt schon auf Seite 6");
    expect(fillPages(book, [{ page: 6, photos: ["0"] }], asset, makeId, true).pages[5].elements).toHaveLength(1);
  });
  it("lehnt unpassende Vorlagen und unbekannte Seiten ab", () => {
    expect(() => fillPages(make(), [{ page: 1, photos: ["1"], template: "gibt-es-nicht" }], asset, makeId, false)).toThrow("gibt es nicht");
    expect(() => fillPages(make(), [{ page: 9, photos: [] }], asset, makeId, false)).toThrow("hat 6 Seiten");
  });
  it("schützt gesperrte Seiten auf jedem Weg", () => {
    const before = make();
    before.pages[2] = { ...before.pages[2], locked: true, elements: fillPages(before, [{ page: 3, photos: ["1"] }], asset, makeId, false).pages[2].elements };
    expect(() => finish(before, changePages(before, { action: "add", count: 2, after: 0 }, makeId))).toThrow("gesperrt");
    expect(() => finish(before, setPrint(before, { width: 150 }, makeId))).toThrow("gesperrt");
    expect(() => finish(before, { ...before, pages: before.pages.map((p) => ({ ...p, locked: false })) })).toThrow("gesperrt");
    expect(finish(before, changePages(before, { action: "add", count: 2 }, makeId)).pages).toHaveLength(8);
    const all = finish(before, setBackground(before, "all", { type: "color", color: "#123456" }, asset));
    expect(all.pages.filter((p) => p.background.type === "color" && p.background.color === "#123456")).toHaveLength(5);
  });
  it("ordnet nur den genannten Bereich an und lässt die Sperren, wie sie sind", () => {
    const before = make(8);
    before.pages[4].locked = true;
    const { book } = arrange(before, photos, "Titel", makeId, { from: 3, to: 6 });
    expect(book.pages.map((p) => p.elements.length > 0)).toEqual([false, false, true, true, false, true, false, false]);
    expect(book.pages.map((p) => p.locked)).toEqual(before.pages.map((p) => p.locked));
  });
  it("ändert nur genannte Eigenschaften und ergänzt Vorgaben bei neuen Elementen", () => {
    const base = editElements(make(), { change: [], remove: [], add: [{ page: 1, type: "photo", x: 20, y: 20, w: 90, h: 60, photo: "1" }, { page: 1, type: "text", x: 20, y: 100, w: 90, h: 20, text: "Hallo" }] }, asset, makeId);
    const [p, t] = base.pages[0].elements;
    const next = editElements(base, { add: [], remove: [{ page: 1, id: t.id }], change: [{ page: 1, id: p.id, set: { effects: { blur: 0.4 } } }] }, asset, makeId);
    expect(next.pages[0].elements).toEqual([{ ...p, effects: { ...(p as { effects: object }).effects, blur: 0.4 } }]);
    expect(() => editElements(base, { add: [], remove: [], change: [{ page: 1, id: t.id, set: { radius: 3 } }] }, asset, makeId)).toThrow("nur bei Fotos");
  });
});
