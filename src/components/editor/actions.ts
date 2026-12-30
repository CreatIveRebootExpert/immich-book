import { wholeCover } from "@/lib/book/cover";
import { bounds, bleedRect, cropRect, pageSide, pictureRect, safeRect, type Rect, coverPages, pagePrint } from "@/lib/book/geometry";
import { NO_EFFECTS, PHOTO_DEFAULTS, TEXT_DEFAULTS } from "@/lib/book/schema";
import type { Asset, Background, BookStyle, Element, OrnamentElement, PhotoElement, ShapeElement, TextElement, TextRole } from "@/lib/book/types";
import { emptyPage } from "@/lib/book/presets";
import { captionStyle, restyle, roleText, styleFonts, styleTexts } from "@/lib/design/apply";
import { frameInsets, makeFrame, type FrameKind } from "@/lib/design/frames";
import { designPages, placeDesign, type Design, type DesignTexts } from "@/lib/design/layouts";
import { artOf, type Art } from "@/lib/design/ornaments";
import { textsOf } from "@/lib/book/parts";
import { browserMetrics, ensureFonts } from "@/lib/fonts/browser";
import type { Photo } from "@/lib/immich/types";
import { smartCrop, textElement } from "@/lib/layout/solver";
import { slots, type Template } from "@/lib/layout/templates";
import { applyTemplate } from "@/lib/layout/solver";
import { change, edit, makeId, rememberAsset, select, selected, useEditor } from "./store";

/** Druckvorgaben der aktiven Seite */
const here = () => pagePrint(get().doc.print, get().page);

const get = useEditor.getState;
const r2 = (v: number) => Math.round(v * 100) / 100;
const blocked = () => !!get().doc.pages[get().page]?.locked;

export const newPhoto = (r: Rect, asset: Asset | null): PhotoElement => ({
  ...PHOTO_DEFAULTS, border: { ...PHOTO_DEFAULTS.border }, id: makeId(), type: "photo", x: r2(r.x), y: r2(r.y), w: r2(r.w), h: r2(r.h), assetId: asset?.id ?? null,
  crop: asset ? smartCrop(asset, r) : { cx: 0.5, cy: 0.5, zoom: 1 }, effects: { ...NO_EFFECTS },
});
export const newText = (r: Rect): TextElement => ({
  ...TEXT_DEFAULTS, id: makeId(), type: "text", x: r2(r.x), y: r2(r.y), w: r2(r.w), h: r2(r.h), text: "Dein Text",
  font: get().doc.style.roles.body.font, sizePt: 18, color: get().doc.style.colors.ink, align: "center", valign: "middle",
});
function insert(el: Element, page = get().page) {
  if (get().doc.pages[page].locked) return;
  change((d) => { d.pages[page].elements.push(el); });
  select([el.id], page);
}
const centered = (w: number, h: number): Rect => {
  const s = safeRect(here(), pageSide(get().page));
  return { x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2, w, h };
};
export const addText = () => { const s = safeRect(here(), pageSide(get().page)); insert(newText(centered(s.w * 0.6, Math.min(24, s.h * 0.2)))); };
export const addFrame = () => { const s = safeRect(here(), pageSide(get().page)); insert(newPhoto(centered(s.w * 0.5, s.w * 0.36), null)); };

/** Setzt ein Foto in den angegebenen oder ausgewählten Rahmen, sonst als neues Element auf die Seite. */
export function placePhoto(photo: Photo, at?: { page: number; x: number; y: number; frame: string | null }) {
  rememberAsset(photo);
  const asset = get().assets[photo.id];
  const page = at?.page ?? get().page;
  if (get().doc.pages[page].locked) return;
  const chosen = at ? at.frame : (selected(get()).find((e) => e.type === "photo" && !e.assetId)?.id ?? get().doc.pages[page].elements.find((e) => e.type === "photo" && !e.assetId)?.id);
  const frame = get().doc.pages[page].elements.find((e) => e.id === chosen && e.type === "photo");
  if (frame) {
    edit([frame.id], (e) => { if (e.type === "photo") { e.assetId = asset.id; e.crop = smartCrop(asset, pictureRect(e)); } });
    return select([frame.id], page);
  }
  const s = safeRect(pagePrint(get().doc.print, page), pageSide(page));
  const k = Math.min((s.w * 0.55) / asset.width, (s.h * 0.55) / asset.height);
  const w = asset.width * k;
  const h = asset.height * k;
  const r = at ? { x: at.x - w / 2, y: at.y - h / 2, w, h } : { x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2, w, h };
  insert(newPhoto(r, asset), page);
}

export function remove() {
  if (blocked()) return;
  const ids = get().selection;
  change((d) => { const p = d.pages[get().page]; p.elements = p.elements.filter((e) => !ids.includes(e.id)); });
  select([]);
}
let clipboard: Element[] = [];
export const copy = () => { clipboard = selected(get()); };
export function paste(source = clipboard, offset = 5) {
  if (!source.length || blocked()) return;
  const list = source.map((e) => ({ ...structuredClone(e), id: makeId(), x: e.x + offset, y: e.y + offset }));
  change((d) => { d.pages[get().page].elements.push(...list); });
  select(list.map((e) => e.id));
}
export const duplicate = () => paste(selected(get()));

export function nudge(dx: number, dy: number) {
  if (!blocked()) edit(get().selection, (e) => { e.x = r2(e.x + dx); e.y = r2(e.y + dy); }, `nudge-${get().selection.join()}`);
}
export function layer(to: "front" | "forward" | "backward" | "back") {
  if (blocked()) return;
  const ids = get().selection;
  change((d) => {
    const els = d.pages[get().page].elements;
    const mine = els.filter((e) => ids.includes(e.id));
    const rest = els.filter((e) => !ids.includes(e.id));
    const first = els.findIndex((e) => ids.includes(e.id));
    const at = to === "front" ? rest.length : to === "back" ? 0 : to === "forward" ? Math.min(rest.length, first + 1) : Math.max(0, first - 1);
    d.pages[get().page].elements = [...rest.slice(0, at), ...mine, ...rest.slice(at)];
  });
}
export type Align = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
/** Mehrere Elemente richten sich aneinander aus, ein einzelnes am Sicherheitsbereich. */
export function align(to: Align) {
  if (blocked()) return;
  const els = selected(get());
  if (!els.length) return;
  const boxes = els.map(bounds);
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const area = els.length > 1 ? { x: x0, y: y0, w: Math.max(...boxes.map((b) => b.x + b.w)) - x0, h: Math.max(...boxes.map((b) => b.y + b.h)) - y0 } : safeRect(here(), pageSide(get().page));
  edit(get().selection, (e) => {
    const b = bounds(e);
    if (to === "left") e.x += area.x - b.x;
    if (to === "right") e.x += area.x + area.w - b.x - b.w;
    if (to === "hcenter") e.x += area.x + area.w / 2 - b.x - b.w / 2;
    if (to === "top") e.y += area.y - b.y;
    if (to === "bottom") e.y += area.y + area.h - b.y - b.h;
    if (to === "vcenter") e.y += area.y + area.h / 2 - b.y - b.h / 2;
    e.x = r2(e.x); e.y = r2(e.y);
  });
}
export function distribute(axis: "x" | "y") {
  const els = selected(get());
  if (blocked() || els.length < 3) return;
  const len = axis === "x" ? "w" : "h";
  const list = els.map((e) => ({ id: e.id, b: bounds(e) })).sort((a, b) => a.b[axis] - b.b[axis]);
  const last = list[list.length - 1].b;
  const gap = (last[axis] + last[len] - list[0].b[axis] - list.reduce((s, i) => s + i.b[len], 0)) / (list.length - 1);
  let at = list[0].b[axis];
  const shift = new Map<string, number>();
  for (const i of list) { shift.set(i.id, at - i.b[axis]); at += i.b[len] + gap; }
  edit(get().selection, (e) => { e[axis] = r2(e[axis] + shift.get(e.id)!); });
}

/** Am Umschlag läuft ein einziger Rahmen über Rückseite, Buchrücken und Titel. */
function spanCover(id: string) {
  const { doc, page, assets } = get();
  const el = doc.pages[page].elements.find((e) => e.id === id);
  if (el?.type !== "photo" || !el.assetId || doc.pages[0].locked || doc.pages[1].locked) return;
  const area = wholeCover(doc.print);
  const asset = assets[el.assetId];
  const whole: PhotoElement = { ...newPhoto(area, asset), effects: { ...el.effects }, crop: smartCrop(asset, area), across: "below" };
  change((d) => {
    for (const q of [d.pages[0], d.pages[1]]) q.elements = q.elements.filter((e) => e.id !== id);
    d.pages[0].elements.unshift(whole);
  });
  select([whole.id], 0);
}

/** Legt ein Foto über beide Seiten: zwei Rahmen mit aneinander anschließenden Ausschnitten. */
export function spanSpread(id: string) {
  const { doc, page, assets } = get();
  const el = doc.pages[page].elements.find((e) => e.id === id);
  const cover = !!doc.print.cover;
  if (cover && page < 2) return spanCover(id);
  const left = pageSide(page) === "left" ? page : page - 1;
  if (el?.type !== "photo" || !el.assetId || left < (cover ? 3 : 0) || !doc.pages[left + 1] || doc.pages[left].locked || doc.pages[left + 1].locked) return;
  const asset = assets[el.assetId];
  const p = pagePrint(doc.print, page);
  const area = bleedRect(p);
  const total = { w: 2 * p.width + 2 * p.bleed, h: area.h };
  const whole = cropRect(asset, total, smartCrop(asset, total));
  const half = (offset: number): PhotoElement => {
    const c = { x: whole.x + (offset / total.w) * whole.w, w: (area.w / total.w) * whole.w };
    const zoom = cropRect(asset, area, { cx: 0.5, cy: 0.5, zoom: 1 }).w / c.w;
    return { ...newPhoto(area, asset), effects: { ...el.effects }, crop: { cx: c.x + c.w / 2, cy: whole.y + whole.h / 2, zoom: Math.max(1, zoom) } };
  };
  const [a, b] = [half(0), half(p.width)];
  change((d) => {
    for (const q of [d.pages[left], d.pages[left + 1]]) q.elements = q.elements.filter((e) => e.id !== id);
    d.pages[left].elements.unshift(a);
    d.pages[left + 1].elements.unshift(b);
  });
  select([a.id], left);
}

const BLANK = (i: number): Asset => ({ id: `leer-${i}`, name: "", mime: "", width: 3000, height: 2000, takenAt: "", place: null, description: null, favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null });
/** Ordnet die Fotos der Seite nach einer Vorlage neu; Bildbearbeitung und Texte bleiben erhalten. */
export function applyTemplateToPage(template: Template) {
  const { doc, page, assets } = get();
  if (blocked()) return;
  const old = doc.pages[page].elements;
  const photos = old.filter((e): e is PhotoElement => e.type === "photo" && !!e.assetId && !!assets[e.assetId]);
  const texts = old.filter((e) => e.type === "text");
  const decoration = old.filter((e) => e.type === "shape" || e.type === "ornament");
  if (photos.length > template.photos) return;
  const list = [...photos.map((e) => assets[e.assetId!]), ...Array.from({ length: template.photos - photos.length }, (_, i) => BLANK(i))];
  const { elements } = applyTemplate({ template, photos: list, print: pagePrint(doc.print, page), side: pageSide(page), makeId });
  const pool = [...photos];
  const next: Element[] = elements.map((e) => {
    if (e.type !== "photo") return e;
    if (e.assetId?.startsWith("leer-")) return { ...e, assetId: null, crop: { cx: 0.5, cy: 0.5, zoom: 1 } };
    const from = pool.splice(pool.findIndex((o) => o.assetId === e.assetId), 1)[0];
    const kept = { ...e, effects: from.effects, radius: from.radius, border: from.border, polaroid: from.polaroid, frame: from.frame, caption: from.caption, shadow: from.shadow };
    return from.polaroid || from.frame ? { ...kept, crop: smartCrop(assets[from.assetId!], pictureRect(kept)) } : kept;
  });
  const s = slots(template, safeRect(pagePrint(doc.print, page), pageSide(page)), doc.print.minGap, list.map((p) => p.width / p.height));
  s.texts.forEach((t, i) => {
    const from = texts[i];
    if (from?.type === "text") next.push({ ...from, x: r2(t.rect.x), y: r2(t.rect.y), w: r2(t.rect.w), h: r2(t.rect.h), rotation: 0 });
    else next.push(...styleTexts([textElement(makeId(), t.rect, t.role, t.role === "title" ? "Titel" : "Bildtext")], doc.style, doc.pages[page].background));
  });
  next.push(...texts.slice(s.texts.length));
  change((d) => { d.pages[page].elements = [...decoration, ...next]; });
  select([]);
}

export function setBackground(bg: Background, everywhere: boolean) {
  const { page } = get();
  change((d) => { (everywhere ? d.pages : [d.pages[page]]).forEach((p) => { if (!p.locked) p.background = bg; }); }, everywhere ? null : `bg-${page}`);
}
/** Seiten entstehen und verschwinden paarweise, damit links und rechts erhalten bleiben. */
export function addPages(after: number) {
  const n = get().doc.print.pageMultiple;
  const c = coverPages(get().doc.print);
  if (get().doc.pages.length - c + n > 300) return;
  const at = after < c ? c : pageSide(after) === "left" ? Math.min(after + 2, get().doc.pages.length) : after + 1;
  change((d) => { d.pages.splice(at, 0, ...Array.from({ length: n }, () => emptyPage(makeId()))); });
  useEditor.setState({ page: at, selection: [], cropping: null });
}
export function deletePages(at: number) {
  const { doc } = get();
  const n = doc.print.pageMultiple;
  const c = coverPages(doc.print);
  if (at < c || doc.pages.length - n < c + 2) return;
  const start = Math.min(pageSide(at) === "right" ? Math.max(c, at - 1) : at, doc.pages.length - n);
  if (doc.pages.slice(start, start + n).some((p) => p.locked)) return;
  change((d) => { d.pages.splice(start, n); });
  useEditor.setState({ page: Math.min(start, doc.pages.length - n - 1), selection: [], cropping: null });
}
export function moveSpread(at: number, dir: -1 | 1) {
  const { doc } = get();
  const left = pageSide(at) === "left" ? at : at - 1;
  const target = left + 2 * dir;
  const first = coverPages(doc.print) + 1;
  if (left < first || target < first || Math.max(left, target) + 1 >= doc.pages.length) return;
  change((d) => { const pair = d.pages.splice(left, 2); d.pages.splice(target, 0, ...pair); });
  useEditor.setState({ page: target, selection: [], cropping: null });
}
export const toggleLock = () => change((d) => { const p = d.pages[get().page]; p.locked = !p.locked; });

export const addShape = (shape: ShapeElement["shape"]) => {
  const { colors } = get().doc.style;
  const size = shape === "line" ? { w: 40, h: 2 } : { w: 40, h: 40 };
  insert({ ...centered(size.w, size.h), id: makeId(), type: "shape", shape, rotation: 0, opacity: 1, across: "no", fill: shape === "line" ? null : colors.ornament, stroke: colors.accent, strokeWidth: shape === "line" ? 0.3 : 0, dashed: false, radius: 0, frame: null });
};
export function addOrnament(ornament: string, art: Art | null = null) {
  const size = artOf({ ornament, art });
  if (!size) return;
  const k = (here().width * 0.4) / Math.max(size.w, size.h);
  const r = centered(Math.max(1, r2(size.w * k)), Math.max(1, r2(size.h * k)));
  insert({ ...r, x: r2(r.x), y: r2(r.y), id: makeId(), type: "ornament", ornament, art, rotation: 0, opacity: 1, across: "no", color: get().doc.style.colors.ornament, flip: false } satisfies OrnamentElement);
}
/** Rahmen eines Fotos: Sofortbild, Schmuckrahmen oder keiner; der Ausschnitt richtet sich an der neuen Bildfläche aus. */
export const setFrame = (id: string, kind: FrameKind | "polaroid" | "none") => edit([id], (e) => {
  if (e.type !== "photo") return;
  const { style } = get().doc, plain = !e.polaroid && !e.frame;
  e.polaroid = kind === "polaroid" ? { side: r2(e.w * 0.05), bottom: r2(e.w * 0.2), color: "#ffffff" } : null;
  e.frame = kind === "polaroid" || kind === "none" ? null : makeFrame(style, kind, e);
  if (plain && kind !== "none" && !e.shadow) e.shadow = 0.4;
  if (e.polaroid && !e.caption) e.caption = { text: "", ...captionStyle(style) };
  const asset = e.assetId ? get().assets[e.assetId] : undefined;
  if (asset) e.crop = smartCrop(asset, pictureRect(e));
});
/** Rahmen eines Rechtecks. Die Öffnung bleibt an ihrem Platz, damit ein neuer Rahmen weiter um die Karte passt. */
export const setShapeFrame = (id: string, kind: FrameKind | "none") => edit([id], (e) => {
  if (e.type !== "shape" || e.shape !== "rect") return;
  const hole = pictureRect(e);
  e.frame = kind === "none" ? null : makeFrame(get().doc.style, kind, hole);
  const i = e.frame ? frameInsets({ w: 1e4, h: 1e4 }, e.frame) : { x: 0, y: 0 };
  Object.assign(e, { x: r2(hole.x - i.x), y: r2(hole.y - i.y), w: r2(hole.w + 2 * i.x), h: r2(hole.h + 2 * i.y) });
});
export function addBorder(kind: FrameKind) {
  const w = r2(Math.min(120, here().width * 0.6)), size = { w, h: r2(w * 0.75) }, frame = makeFrame(get().doc.style, kind, size);
  insert({ ...centered(size.w, size.h), id: makeId(), type: "shape", shape: "rect", rotation: 0, opacity: 1, across: "no", fill: null, stroke: frame.color, strokeWidth: 0, dashed: false, radius: 0, frame });
}

/** Baut Seite oder Doppelseite neu; vorhandene Fotos und Texte ziehen in die Gestaltung um. */
export async function applyDesign(design: Design, frame?: FrameKind) {
  await ensureFonts(styleFonts(get().doc.style));
  const { doc, page, assets } = get();
  const at = designPages(design, doc.pages.length, page, !!doc.print.cover);
  if (!at || at.some((i) => doc.pages[i].locked)) return;
  const old = at.flatMap((i) => doc.pages[i].elements);
  const photos = old.filter((e): e is PhotoElement => e.type === "photo" && !!e.assetId && !!assets[e.assetId]);
  if (photos.length > design.photos) return;
  const texts: DesignTexts = {};
  const rest: TextElement[] = [];
  for (const t of old.flatMap(textsOf)) {
    if (t.role && design.texts.includes(t.role) && !texts[t.role]) texts[t.role] = t.text;
    else if (!t.role && t.id.endsWith("-caption") && design.texts.includes("caption") && !texts.caption) texts.caption = t.text;
    else rest.push(t);
  }
  // Texte ohne Rolle: Der größte ist vermutlich der Titel, der längste der Fließtext.
  const lost: TextElement[] = [];
  for (const t of rest.sort((a, b) => b.sizePt - a.sizePt)) {
    const wish: TextRole[] = t.text.length > 120 ? ["body"] : ["title", "subtitle", "caption", "body", "overline"];
    const free = wish.find((r) => design.texts.includes(r) && !texts[r]);
    if (free) texts[free] = t.text; else lost.push(t);
  }
  const { pages } = placeDesign(doc, page, { design, photos: photos.map((e) => assets[e.assetId!]), texts, frame, makeId, metrics: browserMetrics, samples: true });
  const pool = [...photos];
  const next = pages.map((p, i) => (!at.includes(i) ? p : {
    ...p, elements: [
      ...p.elements.map((e) => { const n = e.type === "photo" ? pool.findIndex((o) => o.assetId === e.assetId) : -1; return n < 0 ? e : { ...e, effects: pool.splice(n, 1)[0].effects }; }),
      // Was keinen Platz findet, bleibt auf der Seite stehen statt zu verschwinden.
      ...(i === page ? lost.map((t) => (t.id.endsWith("-caption") ? { ...t, id: makeId() } : t)) : []),
    ],
  }));
  change((d) => { d.pages = next; });
  select([]);
}

/** Wechselt den Buchstil; ein Undo-Schritt, beim Ziehen am Farbfeld zusammengefasst. */
export async function setStyle(style: BookStyle, key: string | null = null) {
  await ensureFonts([...styleFonts(style), ...get().doc.pages.flatMap((p) => p.elements.flatMap(textsOf))]);
  const { doc } = get();
  change((d) => { d.pages = restyle(doc.pages, doc.style, style, browserMetrics); d.style = style; }, key);
}
export const setRole = (id: string, role: TextRole | null) => edit([id], (e) => {
  if (e.type !== "text") return;
  e.role = role;
  if (role) { const { font, bold, italic, sizePt, color, lineHeight, letterSpacing, hyphenate, paragraphSpacing } = roleText(e.id, get().doc.style, role, e, e.text); Object.assign(e, { font, bold, italic, sizePt, color, lineHeight, letterSpacing, hyphenate, paragraphSpacing }); }
});
