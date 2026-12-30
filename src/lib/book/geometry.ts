import { frameInsets } from "../design/frames";
import type { Asset, BookStyle, Crop, Element, Face, Page, PhotoElement, PrintSettings } from "./types";

export const MM_PER_INCH = 25.4;
export const PT_PER_MM = 72 / MM_PER_INCH;
export const ptToMm = (pt: number) => pt / PT_PER_MM;
export const mmToPt = (v: number) => v * PT_PER_MM;

export type Rect = { x: number; y: number; w: number; h: number };
export type Side = "left" | "right";

/** Seite 1 liegt allein rechts, danach folgen Doppelseiten 2-3, 4-5 ... */
export const pageSide = (index: number): Side => (index % 2 === 0 ? "right" : "left");

/** Mit eigenem Umschlag sind die Seiten 0 (Titel) und 1 (Rückseite) der erste Bogen, siehe cover.ts. */
export function spreads(count: number, cover = false): [number | null, number | null][] {
  const out: [number | null, number | null][] = cover ? [[1, 0], [null, 2]] : [[null, 0]];
  for (let i = cover ? 3 : 1; i < count; i += 2) out.push([i, i + 1 < count ? i + 1 : null]);
  return out;
}

export const coverPages = (p: PrintSettings) => (p.cover ? 2 : 0);
const effective = new WeakMap<PrintSettings, { cover: PrintSettings; inside: PrintSettings }>();
/** Druckvorgaben, die für diese Seite gelten. Umschlagseiten haben eigene Maße; nur bei ihnen bleibt `cover` gesetzt. */
export function pagePrint(p: PrintSettings, index: number): PrintSettings {
  if (!p.cover) return p;
  let e = effective.get(p);
  if (!e) {
    const { width, height, bleed, safe, gutter } = p.cover;
    effective.set(p, (e = { cover: { ...p, width, height, bleed, safe, gutter }, inside: { ...p, cover: null } }));
  }
  return index < 2 ? e.cover : e.inside;
}
/** Abstand vom Ursprung der linken zum Ursprung der rechten Seite; am Umschlag liegt der Buchrücken dazwischen. Erwartet `pagePrint`. */
export const pitch = (p: PrintSettings) => p.width + (p.cover?.spine ?? 0);

export const bleedRect = (p: PrintSettings): Rect => ({ x: -p.bleed, y: -p.bleed, w: p.width + 2 * p.bleed, h: p.height + 2 * p.bleed });

/** Bereich für Texte und wichtige Inhalte; an der Bundseite zählt zusätzlich die Falzzone. */
export function safeRect(p: PrintSettings, side: Side): Rect {
  const inner = Math.max(p.safe, p.gutter);
  const left = side === "right" ? inner : p.safe;
  return { x: left, y: p.safe, w: p.width - p.safe - inner, h: p.height - 2 * p.safe };
}

export function gutterRect(p: PrintSettings, side: Side): Rect {
  return { x: side === "right" ? 0 : p.width - p.gutter, y: 0, w: p.gutter, h: p.height };
}

/** Umschließendes Rechteck eines gedrehten Elements */
export function bounds(el: Rect & { rotation: number }): Rect {
  const a = (el.rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const w = el.w * c + el.h * s;
  const h = el.w * s + el.h * c;
  return { x: el.x + el.w / 2 - w / 2, y: el.y + el.h / 2 - h / 2, w, h };
}

const EPS = 0.01;
export const contains = (outer: Rect, r: Rect) =>
  r.x >= outer.x - EPS && r.y >= outer.y - EPS && r.x + r.w <= outer.x + outer.w + EPS && r.y + r.h <= outer.y + outer.h + EPS;
export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
/** Abstand zweier Rechtecke, 0 bei Berührung oder Überlappung */
export const distance = (a: Rect, b: Rect) =>
  Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Sichtbarer Bildausschnitt als Anteile des Bildes; der Rahmen ist immer vollständig gefüllt. */
export function cropRect(asset: { width: number; height: number }, frame: { w: number; h: number }, crop: Crop): Rect {
  const image = asset.width / asset.height;
  const target = frame.w / frame.h;
  const w = (image > target ? target / image : 1) / crop.zoom;
  const h = (image > target ? 1 : image / target) / crop.zoom;
  return { x: clamp(crop.cx - w / 2, 0, 1 - w), y: clamp(crop.cy - h / 2, 0, 1 - h), w, h };
}

type Framed = Rect & { polaroid?: PhotoElement["polaroid"]; frame?: PhotoElement["frame"] };
/** Fläche des eigentlichen Bildes; bei Sofortbild und Schmuckrahmen liegt sie innerhalb des Rands. */
export function pictureRect(el: Framed): Rect {
  const p = el.polaroid;
  if (!p && el.frame) { const i = frameInsets(el, el.frame); return { x: el.x + i.x, y: el.y + i.y, w: el.w - 2 * i.x, h: el.h - 2 * i.y }; }
  if (!p) return { x: el.x, y: el.y, w: el.w, h: el.h };
  // Auch in winzigen Rahmen bleibt ein Bild übrig.
  const k = Math.min(1, (el.w * 0.8) / (2 * p.side || 1), (el.h * 0.8) / (p.side + p.bottom || 1));
  return { x: el.x + p.side * k, y: el.y + p.side * k, w: el.w - 2 * p.side * k, h: el.h - (p.side + p.bottom) * k };
}

export function effectiveDpi(asset: { width: number; height: number }, el: Framed & { crop: Crop }) {
  const r = pictureRect(el);
  return (cropRect(asset, r, el.crop).w * asset.width) / (r.w / MM_PER_INCH);
}

/** Lage eines Gesichts auf der Seite (ungedrehter Rahmen), null wenn außerhalb des Ausschnitts */
export function faceOnPage(face: Face, asset: Asset, el: PhotoElement): Rect | null {
  const p = pictureRect(el);
  const c = cropRect(asset, p, el.crop);
  const r = { x: p.x + ((face.x - c.x) / c.w) * p.w, y: p.y + ((face.y - c.y) / c.h) * p.h, w: (face.w / c.w) * p.w, h: (face.h / c.h) * p.h };
  if (!overlaps(r, p)) return null;
  if (!el.rotation) return r;
  // Mittelpunkt um die Rahmenmitte mitdrehen
  const a = (el.rotation * Math.PI) / 180;
  const dx = r.x + r.w / 2 - el.x - el.w / 2;
  const dy = r.y + r.h / 2 - el.y - el.h / 2;
  const cx = el.x + el.w / 2 + dx * Math.cos(a) - dy * Math.sin(a);
  const cy = el.y + el.h / 2 + dx * Math.sin(a) + dy * Math.cos(a);
  return bounds({ x: cx - r.w / 2, y: cy - r.h / 2, w: r.w, h: r.h, rotation: el.rotation });
}

const scalePt = (pt: number, k: number) => Math.min(400, Math.max(4, Math.round(pt * k * 10) / 10));
/** Passt Seiten an ein neues Format an: Lage und Größe skalieren gleichmäßig, Inhalte bleiben mittig. */
export function rescalePage(page: Page, from: PrintSettings, to: PrintSettings): Page {
  if (from.width === to.width && from.height === to.height && from.bleed === to.bleed) return page;
  const k = Math.min(to.width / from.width, to.height / from.height);
  const dx = (to.width - from.width * k) / 2;
  const dy = (to.height - from.height * k) / 2;
  const scale = (el: Element): Element => {
    const touchesAll = el.type === "photo" && !el.rotation && contains(el, { x: 0, y: 0, w: from.width, h: from.height });
    if (touchesAll) return { ...el, ...bleedRect(to) };
    const next = { ...el, x: el.x * k + dx, y: el.y * k + dy, w: Math.max(1, el.w * k), h: Math.max(1, el.h * k) };
    if (next.type === "text") next.sizePt = scalePt(next.sizePt, k);
    if (next.type === "shape") { next.strokeWidth = Math.min(50, next.strokeWidth * k); next.radius = Math.min(500, next.radius * k); }
    if (next.type === "photo" && next.polaroid) next.polaroid = { ...next.polaroid, side: Math.min(50, next.polaroid.side * k), bottom: Math.min(100, next.polaroid.bottom * k) };
    if ((next.type === "photo" || next.type === "shape") && next.frame) next.frame = { ...next.frame, width: Math.min(50, Math.max(0.2, next.frame.width * k)) };
    if (next.type === "photo" && next.caption) next.caption = { ...next.caption, sizePt: scalePt(next.caption.sizePt, k) };
    return next;
  };
  return { ...page, elements: page.elements.map(scale) };
}

/** Die Schriftgrößen des Stils wachsen mit dem Format, sonst passten neue Texte nicht zu den vorhandenen. */
export function rescaleStyle(style: BookStyle, from: PrintSettings, to: PrintSettings): BookStyle {
  const k = Math.min(to.width / from.width, to.height / from.height);
  if (k === 1) return style;
  return { ...style, roles: Object.fromEntries(Object.entries(style.roles).map(([r, v]) => [r, { ...v, sizePt: scalePt(v.sizePt, k) }])) as BookStyle["roles"] };
}

/** Was von der Gegenseite über den Falz hereinragt; Seite 1 und eine einzelne letzte Seite haben keine. */
export type Guests = { dx: number; below: Element[]; above: Element[] };
export function facingIndex(count: number, index: number, cover = false): number | null {
  if (cover && index < 3) return index === 2 ? null : 1 - index;
  const i = pageSide(index) === "left" ? index + 1 : index - 1;
  return i < 1 || i >= count ? null : i;
}
export function guestsOf(pages: Page[], index: number, print: PrintSettings): Guests | null {
  const i = facingIndex(pages.length, index, !!print.cover);
  return i === null ? null : guestsFrom(pages[i], pageSide(index), pagePrint(print, index));
}
export const guestsFrom = (facing: Page, side: Side, print: PrintSettings): Guests => ({
  dx: side === "left" ? pitch(print) : -pitch(print),
  below: facing.elements.filter((e) => e.across === "below"), above: facing.elements.filter((e) => e.across === "above"),
});
