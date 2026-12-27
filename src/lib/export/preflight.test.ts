import { expect, it } from "vitest";
import { DEFAULT_PRINT, newBook } from "../book/presets";
import { NO_EFFECTS } from "../book/schema";
import type { Asset, Element } from "../book/types";
import { FALLBACK } from "../render/text";
import { preflight } from "./preflight";

const A = "00000000-0000-4000-8000-000000000001";
const asset: Asset = { id: A, name: "a.jpg", mime: "image/jpeg", width: 6000, height: 6000, takenAt: "", place: null, description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null, faces: [{ x: 0, y: 0.4, w: 0.1, h: 0.1, name: "Eva" }] };
const photo = (o: object): Element => ({ id: "a", type: "photo", x: 20, y: 20, w: 50, h: 50, rotation: 0, opacity: 1, assetId: A, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: NO_EFFECTS, radius: 0, border: { width: 0, color: "#ffffff" }, ...o });
const text = (o: object): Element => ({ id: "t", type: "text", x: 20, y: 20, w: 80, h: 20, rotation: 0, opacity: 1, text: "Hallo", font: "Lora", bold: false, italic: false, sizePt: 12, color: "#000000", align: "left", valign: "top", lineHeight: 1.3, letterSpacing: 0, ...o });
function codes(elements: Element[], small = false) {
  let i = 0;
  const book = newBook(DEFAULT_PRINT, 2, () => `p${i++}`);
  book.assets[A] = small ? { ...asset, width: 300, height: 300 } : asset;
  book.pages[0].elements = elements;
  return preflight(book, () => FALLBACK).filter((x) => x.page === 0).map((x) => x.code);
}

it.each([
  ["unauffälliges Foto", [photo({})], []],
  ["leerer Rahmen", [photo({ assetId: null })], ["empty-frame"]],
  ["fehlendes Bild", [photo({ assetId: A.replace("1", "2").replace(/1$/, "9") })], ["missing"]],
  ["Gesicht im Falz", [photo({ x: 2 })], ["face-gutter"]],
  ["Text im Sicherheitsabstand", [text({ x: 5 })], ["text-safe"]],
  ["Text zu lang", [text({ text: "Hallo ".repeat(200) })], ["overflow"]],
  ["Spalt zu schmal", [photo({}), photo({ id: "b", x: 72 })], ["gap"]],
  ["Überlappung ist erlaubt", [photo({}), photo({ id: "b", x: 60 })], []],
  ["Beschnitt nicht gefüllt", [photo({ y: 0 })], ["bleed"]],
])("%s", (_n, elements, want) => expect(codes(elements)).toEqual(want));
it("meldet zu geringe Auflösung", () => expect(codes([photo({})], true)).toEqual(["dpi"]));
