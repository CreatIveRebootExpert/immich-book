import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bleedRect, contains, guestsOf, pageSide, pictureRect, rescalePage } from "../book/geometry";
import { DEFAULT_PRINT, newBook } from "../book/presets";
import { artSchema, bookSchema, NO_EFFECTS, PHOTO_DEFAULTS, TEXT_DEFAULTS } from "../book/schema";
import type { Asset, Book, TextElement } from "../book/types";
import { buildSheets } from "../export/sheets";
import { preflight } from "../export/preflight";
import { fontFiles } from "../fonts/catalog";
import { metricsFrom } from "../fonts/metrics";
import { toSvgString } from "../render/nodes";
import { pageNodes } from "../render/page";
import { layoutText, type Metrics } from "../render/text";
import { frameNodes } from "../render/frames";
import { restyle, roleProps } from "./apply";
import { frameColors, frameInsets, FRAMES, makeFrame, styleFrame, type FrameKind } from "./frames";
import { DESIGNS, designPages, placeDesign } from "./layouts";
import { ORNAMENTS } from "./ornaments";
import { sizedStyle, STYLES } from "./styles";
import { svgToArt } from "./svg";

const cache = new Map<string, Metrics>();
const metrics = (f: string, b: boolean, i: boolean) => {
  const key = `${f}${b}${i}`;
  if (!cache.has(key)) cache.set(key, metricsFrom(fontFiles(f, b, i)!.map((x) => readFileSync(`public${x.path}`))));
  return cache.get(key)!;
};
let n = 0;
const makeId = () => `d${n++}`;
const asset = (i: number): Asset => ({ id: `00000001-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `${i}.jpg`, width: i % 2 ? 4000 : 6000, height: i % 2 ? 6000 : 4000, takenAt: "2026-06-01T10:00:00Z", mime: "image/jpeg", place: null, camera: null, description: null, people: [], faces: [], tags: [], rating: null, favorite: false, duplicateId: null });
const TEXTS = { overline: "3. – 23. September 2026", title: "Inselhüpfen", subtitle: "Drei Wochen am Meer", body: "Endlich war es so weit. Nach Monaten der Vorfreude saßen wir im Flugzeug.\nAm frühen Morgen landeten wir.", caption: "Gleich geht’s los!" };
const FORMATS = [[210, 210], [297, 210], [210, 297], [148, 148], [420, 297]];

describe("Gestaltungen", () => {
  it.each([undefined, ...FRAMES])("bestehen in jedem Stil und Format die Druckprüfung, und jeder Text passt (Rahmen: %s)", (frame?: FrameKind) => {
    for (const { value } of STYLES) for (const [width, height] of FORMATS) for (const d of DESIGNS) for (const index of d.spread ? [1] : [1, 2]) {
      const print = { ...DEFAULT_PRINT, width, height };
      const photos = Array.from({ length: d.photos }, (_, i) => asset(i));
      const base = { ...newBook(print, 6, makeId), style: sizedStyle(value, print) };
      const texts = Object.fromEntries(d.texts.map((t) => [t, TEXTS[t]]));
      const r = placeDesign(base, index, { design: d, photos, texts, frame, makeId, metrics });
      if (frame) expect(r.pages.flatMap((p) => p.elements).filter((e) => e.type === "photo" && e.polaroid)).toEqual([]);
      const book: Book = bookSchema.parse({ ...base, pages: r.pages, assets: Object.fromEntries(photos.map((p) => [p.id, p])) });
      const at = `${value.id} ${width}x${height} ${d.id} Seite ${index + 1}`;
      expect(r.tight, at).toEqual([]);
      const used = new Set(designPages(d, 6, index)!);
      const issues = preflight(book, metrics).filter((i) => i.page !== null && used.has(i.page) && !["low-dpi", "dpi"].includes(i.code));
      expect(issues.map((i) => `${i.code}: ${i.message}`), at).toEqual([]);
    }
  });
});
describe("Schmuckrahmen", () => {
  const style = (id: string) => STYLES.find((s) => s.value.id === id)!.value;
  const photo = (kind: FrameKind, w: number, h: number, s = STYLES[0].value) => ({ ...PHOTO_DEFAULTS, id: "f", type: "photo" as const, x: 10, y: 20, w, h, assetId: null, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: NO_EFFECTS, frame: makeFrame(s, kind, { w, h }) });
  it("passen zum Leitmotiv, auch bei angepasstem Stil", () => {
    expect(STYLES.map((s) => styleFrame(s.value))).toEqual(["line", "scroll", "corners", "wood", "rope", "deco"]);
    expect(styleFrame({ ...style("inselzeit"), ornament: "compass" })).toBe("line");
  });
  it("lassen in jeder Größe ein Bild übrig und zeichnen nur gültige Zahlen und Farben", () => {
    for (const kind of FRAMES) for (const { value } of STYLES) for (const [w, h] of [[1, 1], [3, 200], [200, 3], [90, 60], [400, 280]]) {
      const el = photo(kind, w, h, value), pic = pictureRect(el), at = `${kind} ${w}x${h}`;
      expect(pic.w, at).toBeGreaterThan(w * 0.19); expect(pic.h, at).toBeGreaterThan(h * 0.19);
      expect(contains(el, pic), at).toBe(true);
      const svg = frameNodes(el, el.frame, "x", true).map(toSvgString).join("");
      expect(svg, at).not.toMatch(/NaN|Infinity|undefined|#[0-9a-f]*[^0-9a-f"][0-9a-f]*" /);
      expect(svg.length, at).toBeLessThan(250_000);
      expect(frameNodes(el, el.frame, "x", true).map(toSvgString).join(""), at).toBe(svg);
    }
  });
  it("wachsen mit dem Format und wechseln die Farben mit dem Stil, nicht aber eigene", () => {
    const page = { ...newBook(DEFAULT_PRINT, 2, makeId).pages[0], elements: [photo("wood", 80, 60, style("waldpfad")), { ...photo("rope", 80, 60), frame: { ...makeFrame(style("waldpfad"), "rope", { w: 80, h: 60 }), color: "#123456" } }] };
    const [next] = restyle([page], style("waldpfad"), style("abendrot"), metrics);
    expect(next.elements[0]).toMatchObject({ frame: { kind: "wood", ...frameColors(style("abendrot"), "wood") } });
    expect(next.elements[1]).toMatchObject({ frame: { kind: "rope", color: "#123456" } });
    const small = rescalePage(page, DEFAULT_PRINT, { ...DEFAULT_PRINT, width: DEFAULT_PRINT.width / 2, height: DEFAULT_PRINT.height / 2 });
    expect((small.elements[0] as typeof page.elements[0]).frame.width).toBeCloseTo(page.elements[0].frame.width / 2);
    expect(frameInsets({ w: 80, h: 60 }, { kind: "scroll", width: 2 })).toEqual({ width: 2, x: 3.4, y: 5 });
  });
});
describe("Buchstil", () => {
  const style = (id: string) => STYLES.find((s) => s.value.id === id)!.value;
  it("ändert nur, was dem alten Stil entspricht, und lässt gesperrte Seiten stehen", () => {
    const [a, b] = [style("inselzeit"), style("abendrot")];
    const t = (o: Partial<TextElement>): TextElement => ({ ...TEXT_DEFAULTS, id: makeId(), type: "text", x: 20, y: 20, w: 150, h: 60, text: "Titel", ...roleProps(a, "title"), role: "title", ...o });
    const page = { ...newBook(DEFAULT_PRINT, 2, makeId).pages[0], background: { type: "color" as const, color: a.colors.paper }, elements: [t({}), t({ font: "Lora", color: "#ff0000" }), t({ role: null, color: a.colors.paper })] };
    const [next, fixed] = restyle([page, { ...page, locked: true }], a, b, metrics);
    expect(next.background).toEqual({ type: "color", color: b.colors.paper });
    expect(next.elements[0]).toMatchObject({ font: b.roles.title.font, color: b.colors[b.roles.title.color] });
    expect(next.elements[1]).toMatchObject({ font: "Lora", color: "#ff0000" });
    expect(next.elements[2]).toMatchObject({ color: a.colors.paper });
    expect(fixed.elements).toEqual(page.elements);
  });
  it("öffnet Bücher aus der Zeit vor den Stilen unverändert", () => {
    const { style: gone, ...old } = newBook(DEFAULT_PRINT, 2, makeId);
    void gone;
    const photo = { id: "p", type: "photo", x: 0, y: 0, w: 50, h: 50, rotation: 0, opacity: 1, assetId: null, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: NO_EFFECTS, radius: 0, border: { width: 0, color: "#ffffff" } };
    const book = bookSchema.parse({ ...old, pages: [{ ...old.pages[0], elements: [photo] }, old.pages[1]] });
    expect(book.style.id).toBe("schlicht");
    expect(book.pages[0].elements[0]).toMatchObject({ ...photo, polaroid: null, caption: null, shadow: 0, across: "no" });
  });
});
describe("Falz", () => {
  it("zeigt ein durchlaufendes Element auf beiden Seiten an derselben Stelle", () => {
    const book = newBook(DEFAULT_PRINT, 4, makeId);
    const a = asset(0);
    book.assets[a.id] = a;
    book.pages[1].elements = [{ ...PHOTO_DEFAULTS, border: { ...PHOTO_DEFAULTS.border }, id: "x", type: "photo", x: 150, y: 20, w: 120, h: 80, assetId: a.id, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: NO_EFFECTS, across: "below" }];
    const ctx = { print: book.print, assets: book.assets, image: () => ({ href: "bild" }), metrics, scope: "t" };
    const svg = (i: number) => pageNodes(book.pages[i], ctx, guestsOf(book.pages, i, book.print)).map(toSvgString).join("");
    expect(svg(2)).toContain("translate(-210 0)");
    expect(svg(2)).toContain('href="bild"');
    expect(svg(3)).not.toContain("bild");
    expect(guestsOf(book.pages, 0, book.print)).toBeNull();
    const ids = [...buildSheets(book, { layout: "spreads", marks: false }, metrics, ctx.image).map((s) => s.svg).join("").matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(pageSide(1)).toBe("left");
    expect(bleedRect(book.print).x).toBe(-3);
  });
});
describe("Silbentrennung", () => {
  it("trennt nur, wenn sie eingeschaltet ist, und verliert keinen Buchstaben", () => {
    const text = "Wochenendausflug Sonnenuntergang Reisevorbereitungen";
    const el: TextElement = { ...TEXT_DEFAULTS, id: "t", type: "text", x: 0, y: 0, w: 28, h: 80, text, font: "Lora", sizePt: 12, color: "#000000" };
    const m = metrics("Lora", false, false);
    const lines = layoutText({ ...el, hyphenate: true }, m).lines.map((l) => l.text.trimEnd());
    expect(lines.some((l) => l.endsWith("-"))).toBe(true);
    expect(lines.join(" ").replace(/- /g, "").replace(/\s+/g, " ")).toBe(text);
    expect(layoutText(el, m).lines.some((l) => l.text.endsWith("-"))).toBe(false);
  });
});
describe("Ornamente und eigene Grafiken", () => {
  it("liefert gültige eingebaute Zeichnungen", () => {
    for (const [id, a] of Object.entries(ORNAMENTS)) expect(artSchema.safeParse(a).success, id).toBe(true);
    for (const s of STYLES) expect(ORNAMENTS[s.value.ornament], s.name).toBeDefined();
  });
  it("übernimmt aus einer SVG-Datei nur Umrisse", () => {
    const art = svgToArt(`<svg viewBox="0 0 100 50" onload="alert(1)"><script>alert(1)</script><style>.a{fill:none;stroke:red;stroke-width:2}</style><defs><path d="M9 9h9"/></defs><g transform="translate(10 0)"><circle cx="5" cy="5" r="5"/><path class="a" d="M0 0L9 9"/></g><image href="https://fremd.example/x.png"/><use href="https://fremd.example/y.svg#z"/></svg>`);
    expect(art).toMatchObject({ w: 100, h: 50 });
    expect(art.parts).toHaveLength(2);
    expect(art.parts[1]).toMatchObject({ stroke: 2, m: [1, 0, 0, 1, 10, 0] });
    expect(JSON.stringify(art)).not.toMatch(/alert|fremd|href/);
    expect(() => svgToArt('<svg viewBox="0 0 9 9"><path d="M0 0&quot; onload=&quot;x"/></svg>')).toThrow();
    expect(() => svgToArt("<svg/>")).toThrow("Maße");
  });
  it("bleibt bei bösartig langen Eingaben schnell", () => {
    for (const bit of ['<a"', "<!--", "<style>", "<a ", "a='", "{"]) {
      const t = performance.now();
      try { svgToArt(bit.repeat(Math.floor(60_000 / bit.length))); } catch { /* ungültig ist hier richtig */ }
      expect(performance.now() - t, bit).toBeLessThan(3000);
    }
  });
});
