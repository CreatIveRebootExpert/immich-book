import { bleedRect, contains, cropRect, faceOnPage, gutterRect, overlaps, pageSide, safeRect, type Rect, type Side, pagePrint } from "../book/geometry";
import { NO_EFFECTS, PHOTO_DEFAULTS, TEXT_DEFAULTS } from "../book/schema";
import type { Asset, BookStyle, Crop, Element, Face, Page, PhotoElement, PrintSettings, TextElement } from "../book/types";
import { styleTexts } from "../design/apply";
import { DEFAULT_FONT } from "../fonts/catalog";
import { MAX_PHOTOS, slots, TEMPLATES, type Template } from "./templates";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function faceUnion(faces: Face[]): Rect | null {
  if (!faces.length) return null;
  // Winzige Gesichter im Hintergrund sollen den Ausschnitt nicht bestimmen.
  const largest = Math.max(...faces.map((f) => f.w * f.h));
  const main = faces.filter((f) => f.w * f.h >= largest * 0.15);
  const x = Math.min(...main.map((f) => f.x));
  const y = Math.min(...main.map((f) => f.y));
  return { x, y, w: Math.max(...main.map((f) => f.x + f.w)) - x, h: Math.max(...main.map((f) => f.y + f.h)) - y };
}

/** Ausschnitt um die Gesichter; `target` ist der Punkt im Rahmen, an dem sie liegen sollen. */
export function smartCrop(asset: Asset, frame: { w: number; h: number }, target = { x: 0.5, y: 0.5 }): Crop {
  const visible = cropRect(asset, frame, { cx: 0.5, cy: 0.5, zoom: 1 });
  const u = faceUnion(asset.faces ?? []);
  const place = (center: number, len: number, t: number) => clamp(center - (t - 0.5) * len, len / 2, 1 - len / 2);
  return {
    cx: place(u ? u.x + u.w / 2 : 0.5, visible.w, u ? target.x : 0.5),
    cy: place(u ? u.y + u.h / 2 : 0.46, visible.h, u ? target.y : 0.5),
    zoom: 1,
  };
}

function targetIn(frame: Rect, area: Rect) {
  const x0 = Math.max(frame.x, area.x);
  const x1 = Math.min(frame.x + frame.w, area.x + area.w);
  const y0 = Math.max(frame.y, area.y);
  const y1 = Math.min(frame.y + frame.h, area.y + area.h);
  return { x: ((x0 + x1) / 2 - frame.x) / frame.w, y: ((y0 + y1) / 2 - frame.y) / frame.h };
}

type Placed = { rect: Rect; asset: Asset; crop: Crop };

/** Kosten eines Fotos im Rahmen: Verlust durch Beschneiden, angeschnittene Gesichter, zu wenig Auflösung */
function slotCost(asset: Asset, rect: Rect, print: PrintSettings, side: Side): { cost: number; crop: Crop } {
  const crop = smartCrop(asset, rect, targetIn(rect, safeRect(print, side)));
  const c = cropRect(asset, rect, crop);
  let cost = 1 - c.w * c.h;
  const probe = { ...rect, crop, rotation: 0 } as PhotoElement;
  const trim = { x: 0, y: 0, w: print.width, h: print.height };
  for (const f of asset.faces ?? []) {
    const inside = Math.max(0, Math.min(f.x + f.w, c.x + c.w) - Math.max(f.x, c.x)) * Math.max(0, Math.min(f.y + f.h, c.y + c.h) - Math.max(f.y, c.y));
    cost += Math.min(0.5, (1 - inside / (f.w * f.h)) * 0.5);
    const on = faceOnPage(f, asset, probe);
    if (on && (overlaps(on, gutterRect(print, side)) || !contains(trim, on))) cost += 0.6;
  }
  const dpi = (c.w * asset.width) / (rect.w / 25.4);
  if (dpi < print.minDpi) cost += 0.8 * (1 - dpi / print.minDpi) + 0.2;
  return { cost, crop };
}

/** Beste Verteilung der Fotos auf die Rahmen; Abweichungen von der Reihenfolge kosten etwas. */
function assign(photos: Asset[], rects: Rect[], print: PrintSettings, side: Side, keepOrder = false): { cost: number; placed: Placed[] } {
  const n = photos.length;
  const m = photos.map((p, i) => rects.map((r, j) => ({ ...slotCost(p, r, print, side), order: keepOrder && i !== j ? 1e3 : (0.12 * Math.abs(i - j)) / n })));
  // Bitmasken-DP: höchstens 9 Fotos, also 512 Zustände
  const best = new Float64Array(1 << n).fill(Infinity);
  const from = new Int8Array(1 << n).fill(-1);
  best[0] = 0;
  const bits = (v: number) => { let c = 0; for (; v; v &= v - 1) c++; return c; };
  for (let mask = 0; mask < 1 << n; mask++) {
    const j = bits(mask);
    if (j >= n || best[mask] === Infinity) continue;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) continue;
      const c = best[mask] + m[i][j].cost + m[i][j].order;
      if (c < best[mask | (1 << i)]) { best[mask | (1 << i)] = c; from[mask | (1 << i)] = i; }
    }
  }
  const placed: Placed[] = new Array(n);
  for (let mask = (1 << n) - 1, j = n - 1; j >= 0; j--) {
    const i = from[mask];
    placed[j] = { rect: rects[j], asset: photos[i], crop: m[i][j].crop };
    mask ^= 1 << i;
  }
  return { cost: n ? best[(1 << n) - 1] / n : 0, placed };
}

export type LayoutInput = {
  template: Template; photos: Asset[]; print: PrintSettings; side: Side; makeId: () => string;
  title?: string; caption?: string; font?: string; textColor?: string;
};

const round = (v: number) => Math.round(v * 100) / 100;

export function applyTemplate(i: LayoutInput): { elements: Element[]; cost: number } {
  if (i.photos.length !== i.template.photos) throw new Error(`Vorlage ${i.template.id} braucht ${i.template.photos} Fotos, erhalten: ${i.photos.length}`);
  const area = i.template.area === "bleed" ? bleedRect(i.print) : safeRect(i.print, i.side);
  const s = slots(i.template, area, i.print.minGap, i.photos.map((p) => p.width / p.height));
  // Im Blocksatz passt jeder Rahmen genau zu seinem Foto, daher bleibt die Reihenfolge fest.
  const { cost: fit, placed } = assign(i.photos, s.photos, i.print, i.side, !!i.template.rows);
  // Leere Fläche kostet, sonst gewänne immer das kleinste unbeschnittene Bild.
  const used = s.photos.reduce((a, r) => a + r.w * r.h, 0) + s.texts.reduce((a, t) => a + t.rect.w * t.rect.h, 0);
  const cost = fit + 0.4 * Math.max(0, 1 - used / (area.w * area.h));
  const elements: Element[] = placed.map(({ rect, asset, crop }) => ({
    ...PHOTO_DEFAULTS, border: { ...PHOTO_DEFAULTS.border }, id: i.makeId(), type: "photo", x: round(rect.x), y: round(rect.y), w: round(rect.w), h: round(rect.h),
    assetId: asset.id, crop, effects: { ...NO_EFFECTS },
  }));
  for (const t of s.texts) {
    const text = (t.role === "title" ? i.title : i.caption)?.trim();
    if (text) elements.push(textElement(i.makeId(), t.rect, t.role, text, i.font, i.textColor));
  }
  return { elements, cost };
}

export function textElement(id: string, r: Rect, role: "title" | "caption", text: string, font = DEFAULT_FONT, color = "#000000"): TextElement {
  // Schriftgröße so, dass der Text grob in den Rahmen passt (0,5 Geviert je Zeichen)
  const base = role === "title" ? Math.min(44, (r.h / 1.3) * 2.2) : 11;
  let size = base;
  while (size > 7) {
    const mm = size * 0.3528;
    const perLine = Math.max(1, Math.floor(r.w / (mm * 0.52)));
    const lines = text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 1.08) / perLine)), 0);
    if (lines * mm * 1.3 <= r.h) break;
    size -= 0.5;
  }
  return {
    ...TEXT_DEFAULTS, id, type: "text", x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h), text, font,
    sizePt: Math.round(size * 2) / 2, color, role, align: "center", valign: "middle",
  };
}

export type PageContent = { title?: string; caption?: string };
/** Passende Vorlagen, beste zuerst */
export function rankTemplates(photos: Asset[], print: PrintSettings, side: Side, content: PageContent = {}, avoid?: string): Template[] {
  const wanted = [content.title && "title", content.caption && "caption"].filter(Boolean).sort().join();
  const fits = TEMPLATES.filter((x) => x.photos === photos.length);
  const exact = fits.filter((x) => [...x.texts].sort().join() === wanted);
  return (exact.length ? exact : fits.filter((x) => !x.texts.length))
    .map((template) => ({
      template,
      cost: applyTemplate({ template, photos, print, side, makeId: () => "x", ...content }).cost + (template.id === avoid ? 0.15 : 0) + (template.area === "bleed" ? 0.1 : 0),
    }))
    .sort((a, b) => a.cost - b.cost)
    .map((x) => x.template);
}

/** Lässt Serienbilder aus derselben Duplikatgruppe bis auf das beste weg. */
export function withoutDuplicates(photos: Asset[]): Asset[] {
  const score = (a: Asset) => (a.favorite ? 1e12 : 0) + (a.rating ?? 0) * 1e10 + a.width * a.height;
  const best = new Map<string, Asset>();
  for (const p of photos) if (p.duplicateId && (!best.has(p.duplicateId) || score(p) > score(best.get(p.duplicateId)!))) best.set(p.duplicateId, p);
  return photos.filter((p) => !p.duplicateId || best.get(p.duplicateId) === p);
}

/** Teilt zeitlich sortierte Fotos auf Seiten auf und schneidet bevorzugt an großen Zeitlücken. */
export function chunkByTime(photos: Asset[], pages: number, maxPerPage = 6): Asset[][] {
  const n = photos.length;
  if (!n || !pages) return [];
  const k = Math.min(pages, n);
  const cap = Math.min(MAX_PHOTOS, Math.max(maxPerPage, Math.ceil(n / k)));
  const ideal = n / k;
  const time = photos.map((p) => Date.parse(p.takenAt) || 0);
  const gapBonus = (i: number) => (i === 0 ? 0 : Math.min(2, Math.log10(1 + Math.max(0, time[i] - time[i - 1]) / 3.6e6)));
  const cost = Array.from({ length: k + 1 }, () => new Float64Array(n + 1).fill(Infinity));
  const prev = Array.from({ length: k + 1 }, () => new Int32Array(n + 1));
  cost[0][0] = 0;
  for (let p = 1; p <= k; p++)
    for (let end = p; end <= n; end++)
      for (let size = 1; size <= Math.min(cap, end); size++) {
        const start = end - size;
        const c = cost[p - 1][start] + ((size - ideal) ** 2) / ideal - gapBonus(start);
        if (c < cost[p][end]) { cost[p][end] = c; prev[p][end] = start; }
      }
  const out: Asset[][] = [];
  for (let p = k, end = n; p > 0; p--) {
    out.unshift(photos.slice(prev[p][end], end));
    end = prev[p][end];
  }
  return out;
}

export type AutoResult = { pages: Page[]; omitted: number };
/** Regelbasierte Anordnung ohne KI: Titelseite, danach chronologisch. Gesperrte Seiten bleiben unberührt. */
export function autoLayout(o: { pages: Page[]; photos: Asset[]; print: PrintSettings; style: BookStyle; title: string; makeId: () => string }): AutoResult {
  const sorted = withoutDuplicates([...o.photos]).sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  const onLocked = new Set(o.pages.filter((p) => p.locked).flatMap((p) => p.elements.map((e) => (e.type === "photo" ? e.assetId : null))));
  let photos = sorted.filter((p) => !onLocked.has(p.id));
  const open = o.pages.map((p, index) => ({ p, index })).filter((x) => !x.p.locked && !(o.print.cover && x.index === 1)); // Die Rückseite gestaltet der Mensch
  const result = [...o.pages];
  const put = (index: number, list: Asset[], content: PageContent, avoid?: string) => {
    const [template] = rankTemplates(list, pagePrint(o.print, index), pageSide(index), content, avoid);
    const page = o.pages[index];
    result[index] = { ...page, elements: styleTexts(applyTemplate({ template, photos: list, print: pagePrint(o.print, index), side: pageSide(index), makeId: o.makeId, ...content }).elements, o.style, page.background) };
    return template.id;
  };
  if (open.length > 1 && open[0].index === 0 && photos.length) {
    const cover = photos.find((p) => p.favorite) ?? photos.find((p) => p.faces?.length) ?? photos[0];
    put(0, [cover], { title: o.title });
    photos = photos.filter((p) => p !== cover);
    open.shift();
  }
  const room = open.length * MAX_PHOTOS;
  let omitted = Math.max(0, photos.length - room);
  if (omitted) {
    // Gleichmäßig ausdünnen, Favoriten zuerst behalten
    const favorites = photos.filter((p) => p.favorite).slice(0, room);
    const rest = photos.filter((p) => !favorites.includes(p));
    const need = room - favorites.length;
    const keep = new Set([...favorites, ...Array.from({ length: need }, (_, i) => rest[Math.floor((i * rest.length) / need)])]);
    photos = photos.filter((p) => keep.has(p));
  }
  omitted += o.photos.length - sorted.length;
  let last: string | undefined;
  const chunks = chunkByTime(photos, open.length);
  open.forEach(({ index }, i) => {
    if (chunks[i]) last = put(index, chunks[i], {}, last);
    else result[index] = { ...o.pages[index], elements: [] };
  });
  return { pages: result, omitted };
}
