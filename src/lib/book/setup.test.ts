import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeChapter } from "../ai/plan";
import { restyle } from "../design/apply";
import { FRAMES, styleFrame } from "../design/frames";
import { landColors, LANDS } from "../design/landscape";
import { designById } from "../design/layouts";
import { sizedStyle, STYLES } from "../design/styles";
import { preflight } from "../export/preflight";
import { fontFiles } from "../fonts/catalog";
import { metricsFrom } from "../fonts/metrics";
import { serverWorld } from "../geo/server";
import type { Metrics } from "../render/text";
import { DEFAULT_PRINT } from "./presets";
import { bookSchema } from "./schema";
import { composeBook, fixedTitles, setupSchema, styledBook, TooFewPages, tripOf, tripPages, type Setup } from "./setup";
import { suggestPlaces, findSpots, type Trip } from "./trip";
import { bleedRect, contains, overlaps, pictureRect, safeRect } from "./geometry";
import type { Asset, Element, PrintSettings, ShapeElement } from "./types";

const cache = new Map<string, Metrics>();
const metrics = (f: string, b: boolean, i: boolean) => {
  const key = `${f}${b}${i}`;
  if (!cache.has(key)) cache.set(key, metricsFrom(fontFiles(f, b, i)!.map((x) => readFileSync(`public${x.path}`))));
  return cache.get(key)!;
};
const world = await serverWorld();
let n = 0;
const makeId = () => `s${n++}`;
type Stay = [name: string, lat: number, lon: number, photos: number];
/** Je Aufenthalt ein Tag */
const album = (stays: Stay[]): Asset[] => stays.flatMap(([name, lat, lon, count], d) => Array.from({ length: count }, (_, i): Asset => {
  const takenAt = new Date(Date.UTC(2026, 4, 1 + d, 9, i)).toISOString();
  return { id: `${String(d + 1).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `${d}-${i}.jpg`, mime: "image/jpeg", width: i % 3 ? 6000 : 4000, height: i % 3 ? 4000 : 6000, takenAt, place: `${name}, Land`, description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null, faces: [], gps: { lat, lon, utc: takenAt } };
}));
const TOUR: Stay[] = [["Husum", 54.477, 9.051, 8], ["Skagen", 57.72, 10.58, 1], ["Husum", 54.477, 9.051, 2], ["Oslo", 59.91, 10.75, 9]];
const setup = (photos: Asset[], trip: Partial<Trip> = {}, more: Partial<Setup> = {}): Setup => setupSchema.parse({ cover: { design: "title-photo" }, chapters: "trip", trip: { places: suggestPlaces(findSpots(photos)), ...trip }, ...more });
const compose = (photos: Asset[], s: Setup, pages: number, print: PrintSettings = DEFAULT_PRINT, style = STYLES[0].value) =>
  composeBook({ book: styledBook(print, pages, sizedStyle(style, print), makeId), photos, title: "Norden", setup: s, world, metrics, makeId });
const icons = (els: { type: string; ornament?: string }[]) => els.flatMap((e) => (e.type === "ornament" && e.ornament!.startsWith("transport-") ? [e.ornament] : []));

describe("Buch aus einer Reise", () => {
  const photos = album(TOUR);
  it("legt je Besuch ein Kapitel an, auch mit einem Foto", () => {
    const r = compose(photos, setup(photos), 16);
    expect(r.chapters.map((c) => c.title)).toEqual(["Husum", "Skagen", "Husum", "Oslo"]);
    expect(r.chapters.map((c) => c.overline)).toEqual(["1. Mai 2026", "2. Mai 2026", "3. Mai 2026", "4. Mai 2026"]);
    expect(r.omitted).toBe(0);
    expect(r.intro).toBeNull();
    expect(r.pages.flatMap((p) => icons(p.elements))).toEqual([]);
  });
  it("zeigt auf Wunsch die Anreise auf jeder Kapitelseite außer der ersten und davor die Route", () => {
    const s = setup(photos, { icons: true, route: true });
    const key = tripOf(photos, s)!.legs[0].key;
    const r = compose(photos, { ...s, trip: { ...s.trip!, modes: { [key]: "ship" } } }, 16);
    expect(r.intro).toBe(1);
    expect(r.chapters[0].page).toBe(2);
    expect(r.chapters.map((c) => icons(r.pages[c.page].elements).length)).toEqual([0, 1, 1, 1]);
    expect(icons(r.pages[r.chapters[1].page].elements)).toEqual(["transport-ship"]);
    expect(icons(r.pages[1].elements)).toContain("transport-ship");
    expect(r.pages[1].elements.flatMap((e) => (e.type === "text" ? [e.text] : []))).toEqual(expect.arrayContaining(["Unsere Route", "Husum", "Skagen", "Oslo"]));
  });
  it("lässt einen Titel aus der Liste vorgehen und gibt Claude beide als fest vor", () => {
    const s = setup(photos, {}, { chapterTitles: { [photos[8].id]: "Am Kap" } });
    const r = compose(photos, s, 16);
    expect(r.chapters.map((c) => c.title)).toEqual(["Husum", "Am Kap", "Husum", "Oslo"]);
    expect(Object.values(fixedTitles(photos, s))).toEqual(["Husum", "Am Kap", "Husum", "Oslo"]);
  });
  it("kommt genau mit der Mindestzahl aus und lehnt weniger ab, mit und ohne Umschlag", () => {
    const { width, height, bleed, safe, gutter } = DEFAULT_PRINT;
    for (const print of [DEFAULT_PRINT, { ...DEFAULT_PRINT, cover: { width, height, bleed, safe, gutter, spine: 8, spineText: "", spineColor: null } }]) {
      const s = setup(photos, { route: true });
      const needed = tripPages(tripOf(photos, s)!, s.trip!, print);
      const r = compose(photos, s, needed, print);
      expect(r.chapters).toHaveLength(4);
      expect(() => compose(photos, s, needed - 2, print)).toThrow(TooFewPages);
    }
  });
  it("behält keine Koordinaten, weder im Buch noch für Claude", () => {
    const r = compose(photos, setup(photos, { route: true, icons: true }), 16);
    expect(JSON.stringify(r.book)).not.toMatch(/"gps"|54\.477/);
    const sent = JSON.stringify(r.chapters.map((c, i) => describeChapter(c.assets, `k${i}`, { names: true, images: false }, [], c.title)));
    expect(sent).not.toMatch(/gps|54\.477|radius|transport/);
  });
});

describe("Karte auf der Routenseite", () => {
  const inseln: Stay[] = [["Mahé", -4.62, 55.45, 4], ["Praslin", -4.33, 55.73, 4]];
  it("liegt unter der Route, nennt nur Sammelspots und bringt keine Koordinaten mit", () => {
    const photos = album(inseln), r = compose(photos, setup(photos, { route: true, icons: true }), 16), els = r.pages[r.intro!].elements;
    expect(els.flatMap((e) => (e.type === "ornament" && e.art ? [e.art.name] : []))).toEqual(["Gewässer", "Küste", "Namensschilder", "Reiseroute"]);
    expect(els.flatMap((e) => (e.type === "text" ? [e.text] : [])).sort()).toEqual(["1.–2. MAI 2026", "Mahé", "Praslin", "Unsere Route"]);
    expect(icons(els)).toEqual(["transport-ship"]);
    expect(JSON.stringify(r.book)).not.toMatch(/"gps"|55\.45|"links"/);
    expect(JSON.stringify(els).length).toBeLessThan(150_000);
  });
});

describe("Rahmen der Karte", () => {
  const photos = album(TOUR);
  const intro = (style: number, frame?: Trip["frame"]) => { const r = compose(photos, setup(photos, { route: true, icons: true, frame }), 16, DEFAULT_PRINT, STYLES[style].value); return r.pages[r.intro!].elements; };
  const border = (els: Element[]) => els.find((e) => e.type === "shape" && e.frame);
  it("folgt dem Buchstil, lässt sich wählen und fasst Karte, Route und Namen ein", () => {
    STYLES.forEach((s, i) => expect(border(intro(i)), s.value.id).toMatchObject({ frame: { kind: styleFrame(s.value) } }));
    for (const frame of FRAMES) {
      const els = intro(0, frame), b = border(els)!, hole = pictureRect(b as ShapeElement);
      expect(b, frame).toMatchObject({ frame: { kind: frame } });
      expect(contains(safeRect(DEFAULT_PRINT, "left"), b) || contains(safeRect(DEFAULT_PRINT, "right"), b), frame).toBe(true);
      for (const e of els) {
        const map = e.type === "ornament" && ["Gewässer", "Wald"].includes(e.art?.name ?? "");
        if (map) expect(contains(e, hole) && contains(b, e), `${frame} ${e.art!.name}`).toBe(true);
        else if ((e.type === "ornament" && !e.art) || (e.type === "text" && ["Husum", "Skagen", "Oslo"].includes(e.text))) expect(contains(hole, e), `${frame} ${e.type}`).toBe(true);
        else if (e.type === "text") expect(overlaps(e, b), `${frame} ${e.text}`).toBe(false);
      }
    }
  });
  it("lässt sich weglassen, dann füllt die Karte die ganze Seite", () => {
    const els = intro(1, "none"), sea = els.find((e) => e.type === "ornament" && e.art?.name === "Gewässer")!;
    expect(border(els)).toBeUndefined();
    expect(contains(sea, bleedRect(DEFAULT_PRINT))).toBe(true);
  });
});

describe("Landschaftsfarben", () => {
  const photos = album([["Tunis", 36.8, 10.18, 2], ["Agadez", 16.97, 7.99, 2], ["Kisangani", 0.52, 25.2, 2], ["Zermatt", 46.02, 7.75, 2]]);
  const page = (i: number) => { const r = compose(photos, setup(photos, { route: true }), 16, DEFAULT_PRINT, STYLES[i].value); return r.pages[r.intro!]; };
  const colors = (p: { elements: Element[] }) => p.elements.flatMap((e) => (e.type === "ornament" && e.art ? [`${e.art.name} ${e.color}`] : e.type === "shape" ? [`Land ${e.fill}`] : []));
  it("zeigt Wüste, Wald und Gebirge unter dem Meer, im Ton des Stils", () => {
    const c = landColors(STYLES[0].value);
    expect(colors(page(0))).toEqual(expect.arrayContaining([`Land ${c.land}`, `Wüste ${c.desert}`, `Wald ${c.forest}`, `Gebirge ${c.mountain}`, `Gewässer ${c.sea}`]));
    for (const { value } of STYLES) expect(new Set(Object.values(landColors(value))).size, value.id).toBe(LANDS.length);
  });
  it("färbt die Karte beim Stilwechsel um", () => {
    for (let i = 1; i < STYLES.length; i++) expect(colors(restyle([page(0)], STYLES[0].value, STYLES[i].value, metrics)[0]), STYLES[i].value.id).toEqual(colors(page(i)));
  });
});

describe("Kapitel- und Routenseite im Druck", () => {
  const worlds: Record<string, Stay[]> = {
    tour: TOUR,
    pazifik: [["Auckland", -36.85, 174.76, 3], ["Fidschi", -17.7, 178.1, 3], ["Samoa", -13.8, -171.8, 3], ["Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogoch", -17.5, -149.5, 3]],
    viele: Array.from({ length: 70 }, (_, i): Stay => [`Ort ${i % 60}`, 45 + ((i * 7) % 60) / 10, 5 + ((i * 13) % 60) / 6, 1]),
    inseln: [["Frankfurt", 50.05, 8.57, 2], ["Dubai", 25.25, 55.36, 2], ["Mahé", -4.62, 55.45, 5], ["Praslin", -4.33, 55.73, 5], ["Mahé", -4.62, 55.45, 2], ["Dubai", 25.25, 55.36, 2]],
    linie: [["Nord", 50, 9, 2], ["Süd", 48, 9, 2]],
  };
  it("besteht in jedem Stil und Format die Druckprüfung und bleibt unter 100 Elementen", () => {
    expect(designById("chapter")).toBeDefined();
    for (const [name, stays] of Object.entries(worlds)) for (const { value } of STYLES) for (const [width, height] of [[210, 210], [297, 210], [210, 297], [148, 148], [420, 297]]) {
      const photos = album(stays), s = setup(photos, { icons: true, route: true }), print = { ...DEFAULT_PRINT, width, height };
      const needed = tripPages(tripOf(photos, s)!, s.trip!, print);
      const r = compose(photos, s, needed, print, value);
      const at = `${name} ${value.id} ${width}x${height}`;
      const book = bookSchema.parse(r.book);
      expect(book.pages[r.intro!].elements.length, at).toBeLessThan(100);
      expect(JSON.stringify(book.pages[r.intro!]).length, at).toBeLessThan(200_000);
      const pages = new Set([r.intro, ...r.chapters.map((c) => c.page)]);
      expect(preflight(book, metrics).filter((i) => pages.has(i.page) && !["low-dpi", "dpi"].includes(i.code)).map((i) => `${i.page} ${i.code}: ${i.message}`), at).toEqual([]);
    }
  }, 60_000);
});
