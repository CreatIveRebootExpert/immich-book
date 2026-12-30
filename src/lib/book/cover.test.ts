import { describe, expect, it } from "vitest";
import { buildSheets } from "../export/sheets";
import { preflight } from "../export/preflight";
import { arrange, changePages, editElements, fillPages, finish, pageIndex, pageNumber, pageRef, pagesInput, printInput, setBackground, setPrint } from "../mcp/edits";
import { designPages, DESIGNS } from "../design/layouts";
import { FALLBACK } from "../render/text";
import { pageLabel, reformat, spreadLabel, wholeCover } from "./cover";
import { bleedRect, facingIndex, pagePrint, pageSide, safeRect, spreads } from "./geometry";
import { DEFAULT_PRINT, newBook, PRINT_TEMPLATES } from "./presets";
import { bookSchema, TEXT_DEFAULTS } from "./schema";
import type { Book, PrintSettings } from "./types";

let n = 0;
const makeId = () => `n${n++}`;
const wmd = PRINT_TEMPLATES[0].value;
// Die Zeichnung der Druckerei zeigt B = 15 mm.
const print: PrintSettings = { ...DEFAULT_PRINT, ...wmd, iccProfileId: "x", cover: { ...wmd.cover!, spine: 15 } };
const sheets = (b: Book, o: object = {}) => buildSheets(b, { layout: "pages", marks: false, ...o }, () => FALLBACK, () => null);

describe("Vorlage WirmachenDruck Hardcover A4 hoch", () => {
  const book = newBook(print, 28, makeId);
  it("ergibt die Bögen der Druckvorlage", () => {
    const all = sheets(book);
    expect(all).toHaveLength(29);
    expect(all[0]).toMatchObject({ pages: [1, 0], media: { w: 475, h: 332 }, trim: { x: 15, y: 15, w: 445, h: 302 } });
    expect(all[1]).toMatchObject({ pages: [2], media: { w: 216, h: 303 }, trim: { x: 3, y: 3, w: 210, h: 297 } });
  });
  it("trifft die eingezeichneten Sicherheitslinien", () => {
    // Aus der PDF-Vorlage gemessen, umgerechnet auf die Schnittkante der jeweiligen Seite
    const lines = (i: number) => { const s = safeRect(pagePrint(print, i), pageSide(i)); return [s.x, s.x + s.w, s.y, s.y + s.h]; };
    expect(lines(1)).toEqual([20 - 15, 218 - 15, 5, 297]);
    expect(lines(0)).toEqual([257 - 245, 455 - 245, 5, 297]);
    expect(lines(2)).toEqual([15 - 3, 208 - 3, 5, 292]);
    expect(lines(3)).toEqual([8 - 3, 201 - 3, 5, 292]);
  });
  it("trennt auf Wunsch Umschlag und Innenteil", () => {
    expect(sheets(book, { part: "cover" }).map((s) => s.pages)).toEqual([[1, 0]]);
    expect(sheets(book, { part: "inside" })).toHaveLength(28);
    expect(sheets(book, { layout: "spreads" }).slice(0, 3).map((s) => s.pages)).toEqual([[1, 0], [2], [3, 4]]);
  });
  it("verlangt die Bundstärke und zählt nur Innenseiten", () => {
    const codes = (b: Book) => preflight(b, () => FALLBACK).filter((i) => i.page === null).map((i) => i.code);
    expect(codes(book)).toEqual([]);
    expect(codes({ ...book, print: { ...print, cover: { ...print.cover!, spine: 0 } } })).toEqual(["spine"]);
    expect(codes({ ...book, pages: book.pages.slice(1) })).toEqual(["page-count"]);
    expect(codes({ ...book, print: { ...print, cover: { ...print.cover!, spineText: "Ein sehr langer Rückentext ".repeat(4) } } })).toEqual(["spine-text"]);
  });
  it("lässt Elemente der Titelseite über Rücken und Rückseite laufen", () => {
    const b = structuredClone(book);
    b.pages[0].elements = [{ ...TEXT_DEFAULTS, id: "t", type: "text", ...wholeCover(print), text: "Hallo", font: "Lora", sizePt: 12, color: "#000000", across: "below" }];
    expect(wholeCover(print)).toEqual({ x: -245, y: -15, w: 475, h: 332 });
    expect(sheets(b)[0].svg.match(/data-el="t"/g)).toHaveLength(3);
  });
});

it("ordnet Seiten, Gegenseiten und Namen richtig zu", () => {
  expect(spreads(6, true)).toEqual([[1, 0], [null, 2], [3, 4], [5, null]]);
  expect([0, 1, 2, 3, 4, 5].map((i) => facingIndex(6, i, true))).toEqual([1, 0, null, 4, 3, null]);
  expect([0, 1, 2].map((i) => pageLabel(print, i))).toEqual(["Titelseite", "Rückseite", "Seite 1"]);
  expect([[1, 0], [null, 2], [3, 4]].map((p) => spreadLabel(print, p))).toEqual(["Umschlag", "1", "2–3"]);
  const spread = DESIGNS.find((d) => d.spread)!;
  expect([0, 1, 2, 3].map((i) => designPages(spread, 6, i, true))).toEqual([null, null, null, [3, 4]]);
});

it("macht aus erster und letzter Seite den Umschlag und wieder zurück", () => {
  const book = newBook(DEFAULT_PRINT, 6, makeId);
  book.pages.forEach((p, i) => { p.elements = [{ ...TEXT_DEFAULTS, id: `t${i}`, type: "text", x: 20, y: 20, w: 80, h: 20, text: `S${i}`, font: "Lora", sizePt: 12, color: "#000000" }]; });
  const names = (b: { pages: Book["pages"] }) => b.pages.map((p) => (p.elements[0]?.type === "text" ? p.elements[0].text : "-"));
  const hard = { ...book, ...reformat(book, print, makeId) };
  expect(names(hard)).toEqual(["S0", "S5", "-", "S1", "S2", "S3", "S4", "-"]);
  expect(bookSchema.safeParse(hard).success).toBe(true);
  expect(bleedRect(pagePrint(hard.print, 0)).w).toBe(245);
  expect(names(reformat(hard, DEFAULT_PRINT, makeId))).toEqual(names(book));
});

it("schützt den Umschlag vor dem Agenten und behält ungenannte Druckvorgaben", () => {
  const book = newBook({ ...print, pageMultiple: 4 }, 8, makeId);
  const next = setPrint(book, printInput.parse({ targetDpi: 250 }), makeId);
  expect(next.print).toEqual({ ...book.print, targetDpi: 250 });
  expect(next.pages).toHaveLength(10);
  const ids = (b: Book) => b.pages.map((p) => p.id);
  expect(ids(changePages(book, { action: "remove", pages: [1, 2, 3, 4] }, makeId))).toEqual(ids(book).filter((_, i) => i < 2 || i > 5));
  expect(ids(changePages(book, { action: "add", count: 4, after: 0 }, makeId)).slice(0, 2)).toEqual(ids(book).slice(0, 2));
  expect(ids(changePages(book, { action: "add", count: 4, after: 0 }, makeId)).slice(6)).toEqual(ids(book).slice(2));
  expect(ids(changePages(book, { action: "move", page: 1, to: 2 }, makeId)).slice(0, 4)).toEqual([0, 1, 3, 2].map((i) => ids(book)[i]));
  expect(pagesInput.safeParse({ action: "remove", pages: ["titel"] }).success).toBe(false);
  expect(changePages(book, { action: "add", count: 4 }, makeId).pages).toHaveLength(14);
});

describe("Seitenangaben für Agenten", () => {
  const book = newBook(print, 8, makeId);
  const none = () => { throw new Error("kein Foto"); };
  const color = { type: "color", color: "#123456" } as const;
  const painted = (b: Book) => b.pages.flatMap((p, i) => (p.background.type === "color" && p.background.color === color.color ? [i] : []));
  it("nennen jede Seite wie Editor und Vorschau", () => {
    for (const b of [book, newBook(DEFAULT_PRINT, 8, makeId)]) b.pages.forEach((_, i) => {
      const ref = pageRef(b.print, i);
      expect(pageNumber.parse(ref)).toBe(ref);
      expect(pageIndex(b, ref)).toBe(i);
      expect(typeof ref === "number" ? `Seite ${ref}` : { titel: "Titelseite", rueckseite: "Rückseite" }[ref]).toBe(pageLabel(b.print, i));
    });
    expect(() => pageIndex(book, 9)).toThrow("8 Innenseiten");
    expect(() => pageIndex(newBook(DEFAULT_PRINT, 8, makeId), "titel")).toThrow("keinen eigenen Umschlag");
  });
  it("treffen in jedem Werkzeug dieselbe Seite", () => {
    expect(painted(setBackground(book, [1, "rueckseite"], color, none))).toEqual([1, 2]);
    const filled = fillPages(book, [{ page: 1, photos: [], title: "Innen" }, { page: "titel", photos: [], title: "Außen" }], none, makeId, false);
    expect(filled.pages.flatMap((p, i) => (p.elements.length ? [i] : []))).toEqual([0, 2]);
    const added = editElements(book, { change: [], remove: [], add: [{ page: 3, type: "text", x: 20, y: 20, w: 50, h: 20, text: "Hallo" }] }, none, makeId);
    expect(added.pages.flatMap((p, i) => (p.elements.length ? [i] : []))).toEqual([4]);
    const locked = structuredClone(book);
    locked.pages[2].locked = true;
    expect(() => setBackground(locked, [1], color, none)).toThrow("Seite 1 ist gesperrt");
    expect(() => finish(locked, { ...locked, pages: locked.pages.map((p) => ({ ...p, background: color })) })).toThrow("Seite 1 ist gesperrt");
  });
  it("lassen den Umschlag bei einem Seitenbereich in Ruhe, solange er nicht genannt ist", () => {
    const before = setBackground(fillPages(book, [{ page: "titel", photos: [], title: "Bleibt" }], none, makeId, false), "all", color, none);
    expect(arrange(before, [], "Neu", makeId, { to: 4 }).book.pages.slice(0, 2)).toEqual(before.pages.slice(0, 2));
    expect(() => arrange(before, [], "Neu", makeId, { from: 4, to: 2 })).toThrow("Seite 4 liegt hinter Seite 2");
  });
});
