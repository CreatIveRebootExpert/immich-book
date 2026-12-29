import { shownSize, visibleFaces } from "../book/blocked";
import { bleedRect, bounds, effectiveDpi, faceOnPage, overlaps, pagePrint, pageSide, safeRect } from "../book/geometry";
import { NO_EFFECTS, PHOTO_DEFAULTS, POLAROID } from "../book/schema";
import type { Asset, Element, Page, PhotoElement, PrintSettings } from "../book/types";
import { ORNAMENTS } from "../design/ornaments";
import { applyTemplate, fillSlots, smartCrop, templatePage, thin, type AutoInput } from "./solver";
import { templateById, TEMPLATES } from "./templates";

export type Variety = "calm" | "varied" | "creative";
export const VARIETIES: { id: Variety; name: string; hint: string }[] = [
  { id: "calm", name: "Ruhig", hint: "gleichmäßige Raster mit Rand" },
  { id: "varied", name: "Abwechslungsreich", hint: "große Bilder, randlose Mosaike, ab und zu Collagen und Panoramen" },
  { id: "creative", name: "Kreativ", hint: "viele Sofortbild-Collagen und Panoramen, mit Ornamenten" },
];

type Kind = "grid" | "hero" | "pano" | "collage" | "mosaic";
type Unit = { kind: Kind; slots: number[]; target: number; min: number; max: number };
const CYCLES: Record<Exclude<Variety, "calm">, Kind[]> = {
  varied: ["hero", "grid", "mosaic", "grid", "collage", "pano", "mosaic", "grid"],
  creative: ["hero", "collage", "mosaic", "pano", "collage", "grid", "hero", "mosaic", "collage"],
};
const RANGE: Record<Kind, [number, number]> = { grid: [1, 9], hero: [1, 1], pano: [1, 1], collage: [3, 6], mosaic: [2, 5] };
/** Mehr Fotos je Seite, und große Bilder machen Platz für die übrigen. */
const CROWDED = 6;

/** 1, wenn das Foto einen Rahmen dieser Größe (mm) scharf genug füllt, sonst der Anteil der nötigen Auflösung */
export const enough = (a: Asset, w: number, h: number, print: PrintSettings) => Math.min(1, 25.4 / Math.max(w / shownSize(a).width, h / shownSize(a).height) / print.minDpi);

/** Durchschnittliche Fotozahl je Seite, wenn Rasterseiten `perPage` Fotos tragen */
export function averagePerPage(variety: Variety, perPage: number): number {
  if (variety === "calm") return perPage;
  let photos = 0, pages = 0;
  for (const kind of CYCLES[variety]) {
    photos += Math.min(RANGE[kind][1], Math.max(RANGE[kind][0], perPage));
    pages += kind === "pano" ? 2 : 1;
  }
  return photos / pages;
}

const fixed = (k: Kind) => k === "hero" || k === "pano";
const unit = (kind: Kind, slots: number[]): Unit => ({ kind, slots, target: 1, min: RANGE[kind][0], max: RANGE[kind][1] });
const density = (units: Unit[], photos: number) => (photos - units.filter((u) => fixed(u.kind)).length) / units.filter((u) => !fixed(u.kind)).length;

/** Welche Art Seite wohin kommt und wie viele Fotos sie etwa trägt; `beat` setzt den Rhythmus über Kapitel fort. */
function plan(slots: number[], variety: Exclude<Variety, "calm">, photos: number, beat: number): Unit[] {
  const cycle = CYCLES[variety];
  let units: Unit[] = [];
  for (let s = 0; s < slots.length; ) {
    let kind = cycle[(beat + units.length) % cycle.length];
    // Ein Panorama braucht eine freie Doppelseite.
    if (kind === "pano" && !(pageSide(slots[s]) === "left" && slots[s + 1] === slots[s] + 1)) kind = "hero";
    const used = kind === "pano" ? 2 : 1;
    units.push(unit(kind, slots.slice(s, s + used)));
    s += used;
  }
  // Zu viele Fotos für die Seiten: erst jedes zweite große Bild, dann die übrigen Besonderheiten werden zu Rastern.
  const heroes = units.filter((u) => u.kind === "hero");
  const order = [...heroes.filter((_, i) => i % 2), ...units.filter((u) => u.kind === "pano"), ...heroes.filter((_, i) => !(i % 2)), ...units.filter((u) => u.kind === "collage" || u.kind === "mosaic")];
  for (const u of order) {
    const avg = density(units, photos);
    if (avg >= 0 && avg <= CROWDED && units.reduce((s, x) => s + x.max, 0) >= photos) break;
    units = units.flatMap((x) => (x === u ? x.slots.map((i) => unit("grid", [i])) : [x]));
  }
  units = units.slice(0, photos);
  const avg = density(units, photos) || 1;
  let flex = 0;
  for (const u of units) {
    if (fixed(u.kind)) continue;
    if (avg < RANGE[u.kind][0]) Object.assign(u, unit("grid", u.slots));
    // Rasterseiten wechseln zwischen dichter und luftiger.
    const wish = u.kind === "grid" ? avg * (flex++ % 2 ? 0.75 : 1.25) : avg;
    u.target = Math.min(u.max, Math.max(u.min, wish));
  }
  return units;
}

/** Großes Format, gern Favoriten und Gesichter, aber scharf und ohne viel Beschnitt */
const highlight = (a: Asset, w: number, h: number, print: PrintSettings) =>
  (a.favorite ? 3 : 0) + (a.rating ?? 0) * 0.4 + (visibleFaces(a).length ? 1 : 0)
  - 2 * Math.abs(Math.log(shownSize(a).width / shownSize(a).height / (w / h))) - (enough(a, w, h, print) < 1 ? 6 : 0);

const spread = (print: PrintSettings) => ({ x: -print.bleed, y: -print.bleed, w: 2 * (print.width + print.bleed), h: print.height + 2 * print.bleed });

/** Quer, scharf genug und kein Gesicht im Falz */
export function panoramaFits(a: Asset, print: PrintSettings): boolean {
  const r = spread(print);
  const size = shownSize(a);
  if (size.width / size.height < 1.25 || enough(a, r.w, r.h, print) < 1) return false;
  const c = smartCrop(a, r);
  const w = Math.min(1, (r.w / r.h) / (a.width / a.height)) / c.zoom;
  return visibleFaces(a).every((f) => {
    const left = r.x + ((f.x - (c.cx - w / 2)) / w) * r.w, right = left + (f.w / w) * r.w;
    return right < print.width - print.gutter || left > print.width + print.gutter;
  });
}

/** Zeitliche Gruppen passend zu den Seiten: Schnitte an Pausen, große Seiten bekommen die besten Fotos. */
function group(photos: Asset[], units: Unit[], print: PrintSettings): Asset[][] | null {
  const n = photos.length;
  const time = photos.map((p) => Date.parse(p.takenAt) || 0);
  const bonus = (i: number) => (i === 0 ? 0 : Math.min(2, Math.log10(1 + Math.max(0, time[i] - time[i - 1]) / 3.6e6)));
  const cost = Array.from({ length: units.length + 1 }, () => new Float64Array(n + 1).fill(Infinity));
  const prev = units.map(() => new Int32Array(n + 1));
  cost[0][0] = 0;
  units.forEach((u, k) => {
    const page = pagePrint(print, u.slots[0]);
    const value = photos.map((a) => {
      if (u.kind === "pano") return panoramaFits(a, page) ? highlight(a, 2 * page.width, page.height, page) : -Infinity;
      return u.kind === "hero" ? highlight(a, page.width, page.height, page) : 0;
    });
    for (let end = 1; end <= n; end++)
      for (let size = u.min; size <= Math.min(u.max, end); size++) {
        const start = end - size;
        const c = cost[k][start] + (size - u.target) ** 2 / u.target - bonus(start) - (fixed(u.kind) ? value[start] * 0.7 : 0);
        if (c < cost[k + 1][end]) { cost[k + 1][end] = c; prev[k][end] = start; }
      }
  });
  if (cost[units.length][n] === Infinity) return null;
  const out: Asset[][] = [];
  for (let k = units.length - 1, end = n; k >= 0; end = prev[k][end], k--) out.unshift(photos.slice(prev[k][end], end));
  return out;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Leitmotiv des Buchstils in einer Ecke, hinter den Fotos */
function ornament(o: AutoInput, index: number, turn: number): Element[] {
  const art = ORNAMENTS[o.style.ornament];
  if (!art) return [];
  const print = pagePrint(o.print, index);
  const s = (Math.min(print.width, print.height) * 0.42) / Math.max(art.w, art.h), w = art.w * s, h = Math.max(1, art.h * s);
  const [cx, cy, rotation] = [[0.9, 0.93, 180], [0.1, 0.07, 0], [0.9, 0.08, 90], [0.1, 0.92, -90]][turn % 4];
  return [{ id: o.makeId(), type: "ornament", ornament: o.style.ornament, art: null, x: r2(print.width * cx - w / 2), y: r2(print.height * cy - h / 2), w: r2(w), h: r2(h), rotation, opacity: 1, across: "no", color: o.style.colors.ornament, flip: false }];
}

// Mittelpunkte in einer Hochformatseite (Anteile der nutzbaren Fläche) und Drehung; Querformate spiegeln an der Diagonale.
const SCATTER: Record<number, [number, number, number][]> = {
  3: [[0.3, 0.19, -5], [0.7, 0.5, 4], [0.32, 0.81, -3]],
  4: [[0.26, 0.26, -5], [0.74, 0.23, 4], [0.26, 0.77, 3], [0.74, 0.74, -4]],
  5: [[0.25, 0.17, -5], [0.75, 0.19, 4], [0.5, 0.5, -2], [0.25, 0.83, 4], [0.75, 0.81, -5]],
  6: [[0.25, 0.17, -5], [0.75, 0.16, 4], [0.25, 0.5, 3], [0.75, 0.5, -4], [0.25, 0.83, -3], [0.75, 0.84, 5]],
};

/** Schräg gestreute Sofortbilder; null, wenn dabei ein Gesicht verdeckt würde. */
export function collage(o: AutoInput, index: number, photos: Asset[]): PhotoElement[] | null {
  const places = SCATTER[photos.length];
  if (!places) return null;
  const print = pagePrint(o.print, index);
  const safe = safeRect(print, pageSide(index));
  const wide = safe.w > safe.h;
  const spots = places.map(([x, y, rotation]) => ({ x: wide ? y : x, y: wide ? x : y, rotation }));
  // Zellen je Richtung: daraus folgt die Größe, mit etwas Überlappung.
  const [cols, rows] = photos.length === 3 ? [1.6, 2.7] : photos.length === 4 ? [1.95, 1.95] : [1.95, 2.85];
  const cellW = safe.w / (wide ? rows : cols), cellH = safe.h / (wide ? cols : rows);
  const out = photos.map((asset, i): PhotoElement => {
    const size = shownSize(asset);
    const ratio = Math.min(1.4, Math.max(0.75, size.width / size.height));
    // Höhe des Sofortbilds zur Breite: Papierrand 5 %, unten 20 %
    const tall = 0.9 / ratio + 0.25;
    const w = Math.min(cellW * 1.04, (cellH * 1.04) / tall), h = w * tall;
    const at = spots[i];
    const frame = { x: 0, y: 0, w, h, rotation: at.rotation };
    const turned = bounds(frame);
    const cx = Math.min(safe.x + safe.w - turned.w / 2, Math.max(safe.x + turned.w / 2, safe.x + safe.w * at.x));
    const cy = Math.min(safe.y + safe.h - turned.h / 2, Math.max(safe.y + turned.h / 2, safe.y + safe.h * at.y));
    const el: PhotoElement = {
      ...PHOTO_DEFAULTS, border: { ...PHOTO_DEFAULTS.border }, id: o.makeId(), type: "photo", assetId: asset.id, effects: { ...NO_EFFECTS }, crop: { cx: 0.5, cy: 0.5, zoom: 1 },
      x: r2(cx - w / 2), y: r2(cy - h / 2), w: r2(w), h: r2(h), rotation: at.rotation, shadow: 0.5, polaroid: { ...POLAROID, side: r2(w * 0.05), bottom: r2(w * 0.2) },
    };
    el.crop = smartCrop(asset, { w: w * 0.9, h: (w * 0.9) / ratio });
    return el;
  });
  const covered = out.some((el, i) => visibleFaces(photos[i]).some((f) => {
    const face = faceOnPage(f, photos[i], el);
    return !!face && out.slice(i + 1).some((above) => overlaps(face, bounds(above)));
  }));
  return covered ? null : out;
}

/** Wie fillSlots, aber mit wechselnden Seitenarten. Liefert die Fotos ohne Platz und den nächsten Takt. */
export function fillRhythm(o: AutoInput & { variety: Variety }, pages: Page[], slots: number[], photos: Asset[], beat = 0): { omitted: number; beat: number } {
  if (o.variety === "calm" || !slots.length || !photos.length) return { omitted: fillSlots(o, pages, slots, photos), beat };
  const units = plan(slots, o.variety, photos.length, beat);
  const room = units.reduce((s, u) => s + u.max, 0);
  const list = thin(photos, room);
  let chunks = group(list, units, o.print);
  // Kein Foto taugt als Panorama: Dann steht dort ein großes Bild und daneben ein Raster.
  if (!chunks) {
    for (let i = units.length - 1; i >= 0; i--) if (units[i].kind === "pano") units.splice(i, 1, unit("hero", [units[i].slots[0]]), { ...unit("grid", [units[i].slots[1]]), target: 3 });
    chunks = group(list, units, o.print);
  }
  if (!chunks) return { omitted: fillSlots(o, pages, slots, photos), beat };

  let last: string | undefined;
  const filled = new Set<number>();
  units.forEach((u, k) => {
    const list = chunks[k];
    const [index] = u.slots;
    const print = pagePrint(o.print, index), side = pageSide(index);
    const page = o.pages[index];
    const put = (elements: Element[]) => { pages[index] = { ...page, elements }; };
    for (const i of u.slots) filled.add(i);
    const use = (id: string) => { put(applyTemplate({ template: templateById(id)!, photos: list, print, side, makeId: o.makeId }).elements); last = id; };
    if (u.kind === "pano") {
      const r = spread(print);
      put([{ ...PHOTO_DEFAULTS, border: { ...PHOTO_DEFAULTS.border }, id: o.makeId(), type: "photo", assetId: list[0].id, effects: { ...NO_EFFECTS }, crop: smartCrop(list[0], r), x: r.x, y: r.y, w: r.w, h: r.h, rotation: 0, across: "below" }]);
      pages[u.slots[1]] = { ...o.pages[u.slots[1]], elements: [] };
      return;
    }
    if (u.kind === "hero") {
      const full = bleedRect(print);
      if (enough(list[0], full.w, full.h, print) === 1) return use("full");
    }
    if (u.kind === "collage") {
      const scattered = collage(o, index, list);
      if (scattered) return put([...ornament(o, index, beat + k), ...scattered]);
    }
    if (u.kind === "mosaic") {
      const best = TEMPLATES.filter((t) => t.mosaic && t.photos === list.length && t.id !== last)
        .map((t) => ({ id: t.id, ...applyTemplate({ template: t, photos: list, print, side, makeId: o.makeId }) }))
        // Randlose Flächen sind groß; ein zu kleines Foto darin fiele im Druck auf.
        .filter((r) => r.elements.every((e) => e.type !== "photo" || effectiveDpi(list.find((a) => a.id === e.assetId)!, e) >= print.minDpi))
        .sort((a, b) => a.cost - b.cost)[0];
      if (best) { last = best.id; return put(best.elements); }
    }
    last = templatePage(o, pages, index, list, {}, last);
    // Luftige Rasterseiten bekommen im kreativen Buch etwas Schmuck.
    if (o.variety === "creative" && list.length <= 3) put([...ornament(o, index, beat + k), ...pages[index].elements]);
  });
  for (const i of slots) if (!filled.has(i)) pages[i] = { ...o.pages[i], elements: [] };
  return { omitted: photos.length - list.length, beat: beat + units.length };
}
