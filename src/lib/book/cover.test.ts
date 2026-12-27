import { describe, expect, it } from "vitest";
import { buildSheets } from "../export/sheets";
import { preflight } from "../export/preflight";
import { printInput, setPrint, changePages } from "../mcp/edits";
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
  expect(() => changePages(book, { action: "remove", pages: [1, 2, 3, 4] }, makeId)).toThrow(/Umschlag/);
  expect(changePages(book, { action: "add", count: 4 }, makeId).pages).toHaveLength(14);
});
