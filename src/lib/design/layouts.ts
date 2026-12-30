import { bleedRect, pageSide, pictureRect, ptToMm, safeRect, type Rect, type Side, pagePrint } from "../book/geometry";
import { NO_EFFECTS, PHOTO_DEFAULTS, POLAROID } from "../book/schema";
import type { Asset, Background, BookStyle, Element, OrnamentElement, Page, PhotoElement, PrintSettings, TextElement, TextRole } from "../book/types";
import { smartCrop } from "../layout/solver";
import { FALLBACK, layoutText, type GetMetrics } from "../render/text";
import { captionStyle, roleText } from "./apply";
import { makeFrame, styleFrame, type FrameKind } from "./frames";
import type { TravelMode } from "../book/trip";
import { ORNAMENTS } from "./ornaments";
import { transportId } from "./transport";

export type DesignTexts = Partial<Record<TextRole, string>>;
type Side2 = { side: Side; elements: Element[] };
/** Zeichenhilfe für eine Seite. Maße kommen aus dem Druckformat, daher passt jede Gestaltung zu jedem Format. */
type Sheet = {
  W: number; H: number; safe: Rect; full: Rect; /** Maßstab gegenüber 21 cm */ k: number;
  photo(r: Rect, more?: Partial<PhotoElement>): void;
  /** Foto im Schmuckrahmen, ohne eigene Wahl in dem des Buchstils */
  framed(r: Rect): void;
  /** Sofortbild oder, falls gewählt, ein Schmuckrahmen mit dem Bildtext darunter */
  polaroid(cx: number, cy: number, w: number, rotation: number, caption?: string, ratio?: number): void;
  /** Setzt Texte untereinander und liefert die Unterkante */
  stack(r: Rect, align: "left" | "center" | "right", items: ("overline" | "title" | "subtitle" | "body" | "caption" | "rule" | "icon")[], valign?: "top" | "middle" | "bottom", /** vergrößert die Schrift, für Titelseiten */ scale?: number): number;
  ornament(cx: number, cy: number, size: number, rotation: number, more?: Partial<OrnamentElement>): void;
};
export type Design = { id: string; name: string; hint: string; spread: boolean; photos: number; texts: TextRole[]; draw: (left: Sheet, right: Sheet) => void };

const SAMPLE: Record<TextRole, string> = {
  overline: "SOMMER 2026", title: "Titel", subtitle: "Ein Untertitel", caption: "Bildtext",
  body: "Hier steht deine Geschichte zu diesen Bildern. Ein paar Sätze genügen.\nEin neuer Absatz beginnt mit etwas Abstand.",
};

export const DESIGNS: Design[] = [
  { id: "title-ornament", name: "Titelseite mit Ornament", hint: "Titel in der Mitte, viel Fläche, Leitmotiv oben und unten", spread: false, photos: 0, texts: ["overline", "title", "subtitle", "caption"],
    draw(_, p) {
      p.ornament(p.W * 0.08, p.H * 0.04, p.W * 0.56, 0);
      p.ornament(p.W * 0.88, p.H * 0.92, p.W * 0.56, 180);
      p.stack({ x: p.safe.x, y: p.H * 0.24, w: p.safe.w, h: p.H * 0.52 }, "center", ["overline", "title", "subtitle", "rule", "caption"], "middle", 1.7);
    } },
  { id: "title-photo", name: "Titelseite mit Foto", hint: "Foto randlos über zwei Drittel, darunter der Titel", spread: false, photos: 1, texts: ["overline", "title", "subtitle"],
    draw(_, p) {
      p.ornament(p.W * 0.96, p.H * 0.94, p.W * 0.42, 180);
      p.photo({ ...p.full, h: p.H * 0.62 - p.full.y });
      p.stack({ x: p.safe.x, y: p.H * 0.65, w: p.safe.w, h: p.safe.y + p.safe.h - p.H * 0.65 }, "center", ["overline", "title", "subtitle"], "middle", 1.25);
    } },
  { id: "opening", name: "Auftakt als Doppelseite", hint: "Links Titel mit Ornamenten bis über den Falz, rechts großes Foto, Sofortbild und Text. Die Überschrift rechts lässt sich danach eigens ändern.", spread: true, photos: 2, texts: ["overline", "title", "subtitle", "body", "caption"],
    draw(l, r) {
      l.ornament(l.W * 0.06, l.H * 0.03, l.W * 0.6, 0);
      l.ornament(l.W * 0.98, l.H * 0.93, l.W * 0.6, 176, { across: "below" });
      l.ornament(l.W * 0.1, l.H * 0.97, l.W * 0.42, -62);
      l.stack({ x: l.safe.x, y: l.H * 0.26, w: l.safe.w, h: l.H * 0.5 }, "center", ["overline", "title", "subtitle"], "middle", 1.7);
      r.photo({ ...r.full, h: r.H * 0.5 - r.full.y });
      story(r, 0.55);
    } },
  { id: "chapter", name: "Kapitelanfang", hint: "Großes Foto oben, darunter Sofortbild neben Überschrift und Text", spread: false, photos: 2, texts: ["overline", "title", "body", "caption"],
    draw(_, p) { p.photo({ ...p.full, h: p.H * 0.5 - p.full.y }); story(p, 0.55); } },
  { id: "white-space", name: "Ein Foto mit viel Weißraum", hint: "Mittig gesetztes Foto, darunter eine Zeile Text", spread: false, photos: 1, texts: ["overline", "caption"],
    draw(_, p) {
      const w = p.safe.w * 0.8, h = Math.min(w * 0.72, p.H * 0.6), y = p.H * 0.42 - h / 2;
      p.photo({ x: p.safe.x + (p.safe.w - w) / 2, y, w, h });
      p.stack({ x: p.safe.x, y: y + h + 9 * p.k, w: p.safe.w, h: p.safe.y + p.safe.h - y - h - 9 * p.k }, "center", ["overline", "caption"]);
    } },
  { id: "framed", name: "Foto im Rahmen", hint: "Ein Foto im Schmuckrahmen des Buchstils, darunter eine Überschrift", spread: false, photos: 1, texts: ["overline", "title", "caption"],
    draw(_, p) {
      const w = Math.min(p.safe.w * 0.92, p.H * 0.9), h = Math.min(w * 0.76, p.H * 0.6), y = p.H * 0.4 - h / 2;
      p.framed({ x: p.safe.x + (p.safe.w - w) / 2, y, w, h });
      p.stack({ x: p.safe.x, y: y + h + 7 * p.k, w: p.safe.w, h: p.safe.y + p.safe.h - y - h - 7 * p.k }, "center", ["overline", "title", "caption"], "middle");
    } },
  { id: "side-story", name: "Foto und Text nebeneinander", hint: "Hohes Foto am Außenrand, daneben Überschrift und Text", spread: false, photos: 1, texts: ["overline", "title", "body"],
    draw(_, p) {
      const outerLeft = p.safe.x < p.W - p.safe.x - p.safe.w || p.safe.x + p.safe.w < p.W - p.safe.x;
      const w = p.W * 0.52, gap = 9 * p.k;
      const at = outerLeft ? { ...p.full, w: w - p.full.x } : { ...p.full, x: p.W - w, w: w - p.full.x };
      p.photo(at);
      const x = outerLeft ? w + gap : p.safe.x;
      const right = outerLeft ? p.safe.x + p.safe.w : p.W - w - gap;
      p.ornament(outerLeft ? p.W * 0.9 : p.W * 0.1, p.H * 0.94, p.W * 0.36, outerLeft ? 180 : -70);
      p.stack({ x, y: p.H * 0.16, w: right - x, h: p.H * 0.62 }, "left", ["icon", "overline", "title", "rule", "body"], "middle");
    } },
  { id: "polaroids", name: "Drei Sofortbilder", hint: "Locker gestreute Sofortbilder unter einer Überschrift", spread: false, photos: 3, texts: ["overline", "title", "caption"],
    draw(_, p) {
      p.ornament(p.W * 0.95, p.H * 0.08, p.W * 0.44, 90);
      p.stack({ x: p.safe.x, y: p.safe.y + 4 * p.k, w: p.safe.w, h: p.H * 0.2 }, "center", ["overline", "title"]);
      const w = Math.min(p.safe.w * 0.44, p.H * 0.33);
      p.polaroid(p.safe.x + p.safe.w * 0.26, p.H * 0.46, w, -5);
      p.polaroid(p.safe.x + p.safe.w * 0.74, p.H * 0.5, w, 4);
      p.polaroid(p.safe.x + p.safe.w * 0.48, p.H * 0.78, w, -2, "caption");
    } },
  { id: "quote", name: "Zitat", hint: "Ein Satz in der Mitte einer ruhigen Seite", spread: false, photos: 0, texts: ["overline", "subtitle", "caption"],
    draw(_, p) {
      p.ornament(p.W / 2, p.H * 0.27, p.W * 0.2, 0);
      p.stack({ x: p.safe.x + p.safe.w * 0.1, y: p.H * 0.36, w: p.safe.w * 0.8, h: p.H * 0.36 }, "center", ["overline", "subtitle", "rule", "caption"], "middle");
    } },
  { id: "panorama", name: "Panorama über den Falz", hint: "Ein Foto läuft über beide Seiten, darunter Titel und Text", spread: true, photos: 1, texts: ["overline", "title", "body"],
    draw(l, r) {
      const h = l.H * 0.62;
      l.photo({ x: l.full.x, y: l.full.y, w: 2 * (l.W - l.full.x), h: h - l.full.y }, { across: "below" });
      const y = h + 7 * l.k;
      l.stack({ x: l.safe.x, y, w: l.safe.w, h: l.safe.y + l.safe.h - y }, "center", ["overline", "title"], "middle");
      r.stack({ x: r.safe.x + r.safe.w * 0.08, y, w: r.safe.w * 0.84, h: r.safe.y + r.safe.h - y }, "left", ["body"], "middle");
    } },
];
export const designById = (id: string) => DESIGNS.find((d) => d.id === id);

/** Sofortbild links, Überschrift und Text rechts daneben */
function story(p: Sheet, top: number) {
  const space = p.safe.y + p.safe.h - p.H * top;
  const w = Math.min(p.safe.w * 0.42, space * 0.82);
  p.polaroid(p.safe.x + w * 0.54, p.H * top + space / 2, w, -3, "caption");
  const x = p.safe.x + w * 1.08 + 8 * p.k;
  p.stack({ x, y: p.H * top, w: p.safe.x + p.safe.w - x, h: space }, "left", ["icon", "overline", "title", "body"], "middle");
}

export type DesignInput = { design: Design; photos: (Asset | null)[]; texts: DesignTexts; print: PrintSettings; style: BookStyle; side: Side; makeId: () => string; metrics?: GetMetrics; /** Schmuckrahmen statt der Sofortbilder und statt des Rahmens zum Stil */ frame?: FrameKind; /** Verkehrsmittel der Anreise, nur in Gestaltungen für Kapitelanfänge */ icon?: TravelMode; /** Platzhalter für fehlende Texte, im Editor erwünscht */ samples?: boolean };
/** Baut die Seite oder Doppelseite; bei einer einzelnen Seite steht sie unter `right`, gleich auf welcher Seite sie liegt. */
export function buildDesign(o: DesignInput): { left: Element[]; right: Element[]; background: Background; /** Texte, die nicht in die Gestaltung passen */ tight: TextRole[] } {
  const { print, style } = o;
  const k = Math.min(print.width, print.height) / 210;
  const queue = [...o.photos];
  const tight = new Set<TextRole>();
  const words = (role: TextRole) => { const t = o.texts[role]?.trim() || (o.samples ? SAMPLE[role] : ""); return role === "overline" ? t.toLocaleUpperCase("de") : t; };
  const sheet = (target: Side2): Sheet => {
    const safe = safeRect(print, target.side);
    const add = (el: Element) => { target.elements.push(el); };
    const frame = (r: Rect, more: Partial<PhotoElement>) => {
      const asset = queue.shift() ?? null;
      const el: PhotoElement = { ...PHOTO_DEFAULTS, border: { ...PHOTO_DEFAULTS.border }, id: o.makeId(), type: "photo", x: r2(r.x), y: r2(r.y), w: r2(r.w), h: r2(r.h), assetId: asset?.id ?? null, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: { ...NO_EFFECTS }, ...more };
      if (asset) el.crop = smartCrop(asset, pictureRect(el));
      add(el);
    };
    return {
      W: print.width, H: print.height, safe, full: bleedRect(print), k, photo: (r, more = {}) => frame(r, more),
      framed: (r) => frame(r, { frame: makeFrame(style, o.frame ?? styleFrame(style), r), shadow: 0.4 }),
      polaroid(cx, cy, w, rotation, caption, ratio = 1) {
        const side = r2(w * 0.05), bottom = r2(w * 0.2), h = (w - 2 * side) / ratio + side + bottom;
        const text = caption ? words("caption") : "";
        if (o.frame) {
          // Schmuckrahmen haben keinen Papierstreifen: Der Bildtext steht als eigenes Feld darunter und dreht sich mit.
          const strip = text ? w * 0.16 : 0, tall = w * 0.95, all = tall + strip, a = (rotation * Math.PI) / 180;
          const low = Math.min(cy, safe.y + safe.h - (all * Math.cos(a) + w * Math.abs(Math.sin(a))) / 2);
          const at = (off: number) => ({ x: cx - Math.sin(a) * off, y: low + Math.cos(a) * off });
          const pic = at(-strip / 2), under = at((all - strip) / 2);
          const box = { x: pic.x - w / 2, y: pic.y - tall / 2, w, h: tall };
          frame(box, { rotation, shadow: 0.5, frame: makeFrame(style, o.frame, box) });
          if (!text) return;
          const el = roleText(o.makeId(), style, "caption", { x: under.x - w * 0.46, y: under.y - strip * 0.36, w: w * 0.92, h: strip * 0.86 }, text, { align: "center", valign: "middle", rotation, lineHeight: 1.1 });
          el.sizePt = shrink(el, 7) ?? (tight.add("caption"), 7);
          return add(el);
        }
        frame({ x: cx - w / 2, y: cy - h / 2, w, h }, { rotation, shadow: 0.5, polaroid: { ...POLAROID, side, bottom }, caption: text ? { text, ...captionStyle(style) } : null });
        const el = target.elements.at(-1);
        // Lange Bildunterschriften schrumpfen, bis sie auf den Papierstreifen passen.
        if (el?.type === "photo" && el.caption) {
          const room = pictureRect(el);
          el.caption.sizePt = shrink({ ...roleText("x", style, "caption", { x: 0, y: 0, w: room.w, h: bottom }, text, { lineHeight: 1.1 }), sizePt: el.caption.sizePt }, 7) ?? (tight.add("caption"), 7);
        }
      },
      stack(r, align, items, valign = "top", scale = 1) {
        type Part = { role: TextRole | "rule" | "icon"; h: number; el: TextElement | null };
        const parts = items.flatMap((role): Part[] => {
          if (role === "rule") return [{ role, h: 6 * k, el: null }];
          if (role === "icon") return o.icon ? [{ role, h: 11 * k, el: null }] : [];
          const text = words(role);
          return text ? [{ role, h: 0, el: roleText(o.makeId(), style, role, { x: r.x, y: 0, w: r.w, h: 500 }, text, { align, sizePt: Math.round(style.roles[role].sizePt * (role === "title" ? scale : 1 + (scale - 1) / 2) * 2) / 2 }) }] : [];
        }).filter((p, i, all) => p.role !== "rule" || (i > 0 && i < all.length - 1));
        const gap = 2.5 * k;
        let total = 0;
        // Erst schrumpft jede Zeile auf die Breite, dann alles gemeinsam auf die Höhe.
        for (const p of parts) if (p.el && p.role !== "body") p.el.sizePt = shrink(p.el, 7, p.role === "title" && !/\s/.test(p.el.text)) ?? p.el.sizePt;
        for (let round = 0; round < 40; round++) {
          for (const p of parts) if (p.el) p.h = Math.ceil((measure(p.el).height + 0.3) * 10) / 10;
          total = parts.reduce((s, p) => s + p.h, 0) + gap * Math.max(0, parts.length - 1);
          if (total <= r.h) break;
          for (const p of parts) if (p.el) p.el.sizePt = Math.max(p.role === "body" ? 8 : 7, Math.round(p.el.sizePt * 0.95 * 2) / 2);
        }
        if (total > r.h + 0.1) { const last = parts.findLast((p) => p.el); if (last) tight.add(last.role as TextRole); }
        let y = valign === "top" ? r.y : valign === "middle" ? r.y + Math.max(0, (r.h - total) / 2) : r.y + r.h - total;
        for (const p of parts) {
          if (p.role === "icon") {
            const w = p.h;
            add({ id: o.makeId(), type: "ornament", ornament: transportId(o.icon!), art: null, x: r2(align === "left" ? r.x : align === "right" ? r.x + r.w - w : r.x + (r.w - w) / 2), y: r2(y), w: r2(w), h: r2(w), rotation: 0, opacity: 1, across: "no", color: style.colors.accent, flip: false });
          } else if (p.el) add({ ...p.el, y: r2(y), h: r2(Math.min(p.h, Math.max(4, r.y + r.h - y))) });
          else {
            const w = 24 * k;
            add({ id: o.makeId(), type: "shape", shape: "line", x: r2(align === "left" ? r.x : align === "right" ? r.x + r.w - w : r.x + (r.w - w) / 2), y: r2(y + p.h / 2 - 1), w: r2(w), h: 2, rotation: 0, opacity: 1, across: "no", fill: null, stroke: style.colors.accent, strokeWidth: 0.3, dashed: false, radius: 0, frame: null });
          }
          y += p.h + gap;
        }
        return y - gap;
      },
      ornament(cx, cy, size, rotation, more = {}) {
        const art = ORNAMENTS[style.ornament];
        if (!art) return;
        const s = size / Math.max(art.w, art.h), w = art.w * s, h = art.h * s;
        add({ id: o.makeId(), type: "ornament", ornament: style.ornament, art: null, x: r2(cx - w / 2), y: r2(cy - h / 2), w: r2(w), h: r2(Math.max(1, h)), rotation, opacity: 1, across: "no", color: style.colors.ornament, flip: false, ...more });
      },
    };
  };
  const face = (el: { font: string; bold: boolean; italic: boolean }) => o.metrics?.(el.font, el.bold, el.italic) ?? FALLBACK;
  const measure = (el: Parameters<typeof layoutText>[0]) => layoutText(el, face(el));
  /** Verkleinert, bis der Text ohne zerrissene Wörter passt; null, wenn er selbst in `min` pt zu groß ist. */
  function shrink(el: Parameters<typeof layoutText>[0], min: number, oneLine = false): number | null {
    const m = face(el);
    for (let sizePt = el.sizePt; sizePt >= min; sizePt = Math.min(sizePt - 0.5, Math.round(sizePt * 0.97 * 2) / 2)) {
      const at = { ...el, sizePt };
      const widest = Math.max(...el.text.split(/\s+/).map((w) => (m.width(w) + w.length * el.letterSpacing) * ptToMm(sizePt)));
      const l = layoutText(at, m);
      if (!l.overflow && widest <= el.w && (!oneLine || l.lines.length === 1)) return sizePt;
    }
    return null;
  }
  const left: Side2 = { side: "left", elements: [] };
  const right: Side2 = { side: o.design.spread ? "right" : o.side, elements: [] };
  o.design.draw(sheet(left), sheet(right));
  return { left: left.elements, right: right.elements, background: { type: "color", color: style.colors.paper }, tight: [...tight] };
}
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Seiten, die eine Gestaltung an dieser Stelle belegt; null, wenn hier keine Doppelseite liegt. */
export function designPages(design: Design, count: number, index: number, cover = false): number[] | null {
  if (!design.spread) return [index];
  const left = pageSide(index) === "left" ? index : index - 1;
  return left < (cover ? 3 : 1) || left + 1 >= count ? null : [left, left + 1];
}
/** Belegt die Seiten neu; ihr bisheriger Inhalt entfällt. */
export function placeDesign(book: { pages: Page[]; print: PrintSettings; style: BookStyle }, index: number, o: Pick<DesignInput, "design" | "photos" | "texts" | "makeId" | "metrics" | "samples" | "icon" | "frame">): { pages: Page[]; tight: TextRole[] } {
  const at = designPages(o.design, book.pages.length, index, !!book.print.cover);
  if (!at) throw new Error("Hier liegt keine Doppelseite.");
  const d = buildDesign({ ...o, print: pagePrint(book.print, index), style: book.style, side: pageSide(index) });
  const pages = [...book.pages];
  at.forEach((i, n) => { pages[i] = { ...pages[i], background: { ...d.background }, elements: at.length === 2 && n === 0 ? d.left : d.right }; });
  return { pages, tight: d.tight };
}
