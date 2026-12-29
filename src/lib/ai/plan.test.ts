import { describe, expect, it } from "vitest";
import { DEFAULT_PRINT, newBook } from "../book/presets";
import { TEXT_DEFAULTS } from "../book/schema";
import type { Asset, TextElement } from "../book/types";
import { FALLBACK } from "../render/text";
import { applyTexts, buildPages, chapterTexts, describeAll, describeChapter, fillGaps, hideNames, readable, split } from "./plan";

const asset = (i: number, o: Partial<Asset> = {}): Asset => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `IMG_${i}.jpg`, mime: "image/jpeg", width: i % 3 ? 4000 : 3000, height: i % 3 ? 3000 : 4000, takenAt: new Date(Date.UTC(2026, 4, 1 + Math.floor(i / 25) * 5, 8, i)).toISOString(), place: "Husum", description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: "Kamera X", faces: [], ...o });
let n = 0;
const makeId = () => `id${n++}`;
const book = (pages: number) => newBook(DEFAULT_PRINT, pages, makeId);

describe("Datenschutz", () => {
  it.each([["Ada am Strand", "[Person] am Strand"], ["Adas Boot", "[Person] Boot"], ["ADA!", "[Person]!"], ["Adapter und Kanada", "Adapter und Kanada"], ["mit Ben Öztürk", "mit [Person]"], ["Frau Öztürk", "Frau [Person]"]])("%s", (a, b) => expect(hideNames(a, ["Ada", "Ben Öztürk"])).toBe(b));
  it("sendet weder Dateiname, Kamera noch IDs", () => {
    const out = JSON.stringify(describeAll([asset(1, { duplicateId: "geheime-gruppe", people: ["Ada"], description: "Ada winkt", tags: ["Ada"] })], { names: false, images: false }, ["Ada"]));
    expect(out).not.toMatch(/IMG_|Kamera|0000-4000|geheime|Ada/);
    expect(out).toContain("Husum");
  });
  it("fasst ein Kapitel ohne Dateinamen, Namen und IDs zusammen", () => {
    const list = [0, 1, 2, 30].map((i) => asset(i, { people: ["Ada"], description: "Ada winkt", tags: ["Hafen"], favorite: i === 1 }));
    const c = describeChapter(list, "k1", { names: false, images: false }, ["Ada"], "Mit Ada");
    expect(c).toEqual({ id: "k1", von: "2026-05-01", bis: "2026-05-06", fotos: 4, favoriten: 1, orte: ["Husum"], beschreibungen: ["[Person] winkt"], schlagworte: ["Hafen"], titel_vorgegeben: "Mit [Person]" });
    expect(describeChapter(list, "k1", { names: true, images: false }, [])).toMatchObject({ personen: ["Ada"] });
  });
});
it("teilt an Zeitlücken, verliert nichts und gibt jedem Abschnitt Seiten", () => {
  for (const [photos, pages, size] of [[200, 60, 40], [100, 3, 10], [30, 24, 40], [7, 2, 2]]) {
    const list = Array.from({ length: photos }, (_, i) => asset(i));
    const parts = split(list, Array.from({ length: pages }, (_, i) => i), size);
    expect(parts.flatMap((p) => p.photos)).toEqual(list);
    expect(parts.flatMap((p) => p.slots)).toEqual(Array.from({ length: pages }, (_, i) => i));
    expect(parts.every((p) => p.photos.length && p.slots.length)).toBe(true);
  }
  expect(split(Array.from({ length: 50 }, (_, i) => asset(i)), [0, 1, 2, 3], 25)[0].photos).toHaveLength(25);
});
it("wirft erfundene und doppelte Fotos weg, ersetzt unpassende Vorlagen und füllt Lücken", () => {
  const b = book(4);
  const part = { photos: Array.from({ length: 6 }, (_, i) => asset(i)), slots: [0, 1, 2, 3] };
  const page = { title: "", caption: "", background: "nein" };
  const r = buildPages({ pages: [{ ...page, template: "one", photos: ["f1", "f2", "f1", "f77"] }, { ...page, template: "", photos: ["f2"] }, { ...page, template: "full", photos: ["f3"], caption: "Text" }] }, part, b, makeId);
  expect([...r.pages.keys()]).toEqual([0, 1]);
  expect(r.unused).toHaveLength(3);
  expect(r.pages.get(1)!.elements.some((e) => e.type === "text" && e.text === "Text")).toBe(true);
  const f = fillGaps(b, r.pages, part.slots, r.unused, "Titel", makeId);
  const ids = [...f.pages.values()].flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" ? [e.assetId] : [])));
  expect([f.pages.size, f.filled, new Set(ids).size, ids.length]).toEqual([4, 2, 6, 6]);
});
it("ändert bei Texten nur den Wortlaut", () => {
  const b = book(2);
  const text: TextElement = { ...TEXT_DEFAULTS, id: "a", type: "text", x: 20, y: 20, w: 60, h: 10, rotation: 3, text: "Alt", font: "Lora", sizePt: 12, color: "#000000" };
  b.pages[0].elements = [text, { ...text, id: "b" }];
  const r = applyTexts({ texts: [{ id: "t1", text: "Neu" }, { id: "t1", text: "Nochmal" }, { id: "t2", text: "lang ".repeat(100) }, { id: "t9", text: "x" }] }, b, () => FALLBACK);
  expect(r).toMatchObject({ changed: 1, tooLong: 1 });
  expect(r.pages.get(0)!.elements).toEqual([{ ...text, text: "Neu" }, { ...text, id: "b" }]);
});
it("ordnet Kapiteltexte zu und verwirft Unbekanntes und den Namensplatzhalter", () => {
  const answer = { chapters: [{ id: "k2", title: "Watt", body: "Mit [Person] im Watt." }, { id: "k9", title: "x", body: "y" }, { id: "k2", title: "Nochmal", body: "z" }] };
  expect(chapterTexts(answer, [{ id: "a" }, { id: "b" }])).toEqual({ b: { title: "Watt", body: "" } });
});
it("wählt lesbare Textfarben", () => expect([readable({ type: "color", color: "#ffffff" }), readable({ type: "color", color: "#1c2733" })]).toEqual(["#000000", "#ffffff"]));
