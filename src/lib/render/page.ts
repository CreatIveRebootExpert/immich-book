import { spineColor, spineText } from "../book/cover";
import { legible } from "../design/color";
import { bleedRect, cropRect, pictureRect, ptToMm, type Guests, type Rect } from "../book/geometry";
import { captionText } from "../book/parts";
import type { Asset, Background, Effects, Element, OrnamentElement, Page, PhotoElement, PrintSettings, ShapeElement, TextElement, BookStyle } from "../book/types";
import { artOf } from "../design/ornaments";
import { frameNodes, frameOutline } from "./frames";
import { h, type Node } from "./nodes";
import { patternPath } from "./patterns";
import { FALLBACK, layoutText, type GetMetrics } from "./text";

/** Bildquelle samt dem Bildausschnitt, den die Datei enthält (Editor: ganzes Bild, Export: nur der sichtbare Teil) */
export type ImageSource = { href: string; region?: Rect };
export type RenderContext = {
  print: PrintSettings;
  assets: Record<string, Asset>;
  image: (assetId: string, effects: Effects | { blur: number }, key: string) => ImageSource | null;
  metrics: GetMetrics;
  /** macht clipPath-Kennungen eindeutig, wenn eine Seite mehrfach im Dokument steht */
  scope: string;
  /** rückt den linken Rand des Hintergrunds ein, damit am Falz durchlaufende Bilder keine Haarlinie zeigen */
  paperInset?: number;
};

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
const n = (v: number) => Math.round(v * 10000) / 10000;

function imageNode(src: ImageSource, visible: Rect, frame: Rect): Node {
  const region = src.region ?? FULL;
  const sx = frame.w / visible.w;
  const sy = frame.h / visible.h;
  return h("image", {
    href: src.href, x: n(frame.x + (region.x - visible.x) * sx), y: n(frame.y + (region.y - visible.y) * sy),
    width: n(region.w * sx), height: n(region.h * sy), preserveAspectRatio: "none",
  });
}

export function backgroundNodes(bg: Background, area: Rect, ctx: RenderContext, pageId: string): Node[] {
  const rect = (attrs: Node["attrs"]) => h("rect", { x: area.x, y: area.y, width: area.w, height: area.h, ...attrs });
  switch (bg.type) {
    case "color":
      return [rect({ fill: bg.color })];
    case "gradient": {
      const a = ((bg.angle - 90) * Math.PI) / 180;
      const id = `${ctx.scope}-g-${pageId}`;
      return [
        h("defs", {}, [
          h("linearGradient", { id, x1: n(0.5 - Math.cos(a) / 2), y1: n(0.5 - Math.sin(a) / 2), x2: n(0.5 + Math.cos(a) / 2), y2: n(0.5 + Math.sin(a) / 2) }, [
            h("stop", { offset: 0, "stop-color": bg.from }),
            h("stop", { offset: 1, "stop-color": bg.to }),
          ]),
        ]),
        rect({ fill: `url(#${id})` }),
      ];
    }
    case "pattern": {
      const { d, stroke } = patternPath(bg.pattern, area, bg.scale);
      return [rect({ fill: bg.bg }), h("path", stroke ? { d, fill: "none", stroke: bg.fg, "stroke-width": stroke } : { d, fill: bg.fg })];
    }
    case "photo": {
      const asset = ctx.assets[bg.assetId];
      const src = asset && ctx.image(bg.assetId, { blur: bg.blur }, `bg-${pageId}`);
      if (!src) return [rect({ fill: "#dddddd" })];
      return [imageNode(src, cropRect(asset, area, { cx: 0.5, cy: 0.5, zoom: 1 }), area), rect({ fill: bg.tint, "fill-opacity": bg.tintOpacity })];
    }
  }
}

/** Weicher Schatten aus gestaffelten Flächen: bleibt Vektor, ein SVG-Filter würde im PDF zum RGB-Bild. */
function shadowNodes(el: PhotoElement): Node[] {
  const steps = 7, reach = Math.min(4, Math.max(1.2, Math.min(el.w, el.h) * 0.045));
  const round = el.polaroid || el.frame ? 0 : el.radius;
  return (!el.polaroid && el.frame ? frameOutline(el, el.frame) : [el]).flatMap((r) => Array.from({ length: steps }, (_, i) => {
    const grow = reach * (1 - (2 * i) / steps) * 0.6;
    return h("rect", { x: n(r.x - grow), y: n(r.y - grow + reach * 0.4), width: n(Math.max(0, r.w + 2 * grow)), height: n(Math.max(0, r.h + 2 * grow)), rx: n(Math.max(0, grow) + round) || undefined, fill: "#000000", "fill-opacity": n((el.shadow * 0.5) / steps), "pointer-events": "none" });
  }));
}

function photoNodes(el: PhotoElement, ctx: RenderContext): Node[] {
  const pic = pictureRect(el), frame = el.polaroid ? null : el.frame;
  const box = { x: n(pic.x), y: n(pic.y), width: n(pic.w), height: n(pic.h), rx: el.polaroid || frame ? undefined : Math.min(el.radius, el.w / 2, el.h / 2) || undefined };
  const out: Node[] = el.shadow > 0 ? shadowNodes(el) : [];
  if (el.polaroid) out.push(h("rect", { x: el.x, y: el.y, width: el.w, height: el.h, fill: el.polaroid.color }));
  const asset = el.assetId ? ctx.assets[el.assetId] : undefined;
  const src = asset && ctx.image(asset.id, el.effects, el.id);
  if (asset && src) {
    const id = `${ctx.scope}-c-${el.id}`;
    out.push(h("defs", {}, [h("clipPath", { id }, [h("rect", box)])]), h("g", { "clip-path": `url(#${id})` }, [imageNode(src, cropRect(asset, pic, el.crop), pic)]));
  } else {
    out.push(h("rect", { ...box, fill: "#e5e2dc" }));
  }
  const caption = captionText(el);
  if (caption) out.push(...lineNodes(caption, ctx));
  if (frame) out.push(...frameNodes(el, frame, `${ctx.scope}-f-${el.id}`));
  else if (el.border.width > 0 && !el.polaroid) {
    const b = Math.min(el.border.width, el.w / 2, el.h / 2);
    out.push(h("rect", { x: el.x + b / 2, y: el.y + b / 2, width: el.w - b, height: el.h - b, rx: Math.max(0, el.radius - b / 2) || undefined, fill: "none", stroke: el.border.color, "stroke-width": b }));
  }
  return out;
}

function lineNodes(el: TextElement, ctx: RenderContext): Node[] {
  const layout = layoutText(el, ctx.metrics(el.font, el.bold, el.italic) ?? FALLBACK);
  const size = ptToMm(el.sizePt);
  return layout.lines.filter((l) => l.text).map((l) =>
    h("text", {
      x: n(el.x + l.x), y: n(el.y + l.y), fill: el.color, "font-family": `'${el.font.replace(/['\\]/g, "")}'`, "font-size": n(size),
      "font-weight": el.bold ? 700 : 400, "font-style": el.italic ? "italic" : undefined, "letter-spacing": el.letterSpacing ? n(el.letterSpacing * size) : undefined,
      "text-rendering": "geometricPrecision", "xml:space": "preserve", class: "fb-text",
    }, l.text),
  );
}
/** Unsichtbare Fläche, damit der ganze Rahmen anklickbar ist */
const hitArea = (el: Rect) => h("rect", { x: el.x, y: el.y, width: el.w, height: el.h, fill: "none", "pointer-events": "all" });

function shapeNodes(el: ShapeElement, ctx: RenderContext): Node[] {
  const w = el.strokeWidth;
  const line = { stroke: w ? el.stroke : undefined, "stroke-width": w ? n(w) : undefined, "stroke-dasharray": el.dashed && w ? `${n(w * 4)} ${n(w * 3)}` : undefined };
  if (el.shape === "line") return [hitArea(el), h("path", { d: `M${n(el.x)} ${n(el.y + el.h / 2)}h${n(el.w)}`, fill: "none", ...line })];
  // Der Strich liegt ganz innerhalb des Rahmens, damit die Maße stimmen.
  const i = Math.min(w, el.w, el.h) / 2;
  const fill = el.fill ?? "none";
  if (el.shape === "rect" && el.frame) {
    const p = pictureRect(el);
    return [hitArea(el), ...(el.fill ? [h("rect", { x: n(p.x), y: n(p.y), width: n(p.w), height: n(p.h), fill })] : []), ...frameNodes(el, el.frame, `${ctx.scope}-f-${el.id}`, true)];
  }
  if (el.shape === "ellipse") return [hitArea(el), h("ellipse", { cx: n(el.x + el.w / 2), cy: n(el.y + el.h / 2), rx: n(el.w / 2 - i), ry: n(el.h / 2 - i), fill, ...line })];
  return [hitArea(el), h("rect", { x: n(el.x + i), y: n(el.y + i), width: n(el.w - 2 * i), height: n(el.h - 2 * i), rx: n(Math.max(0, Math.min(el.radius, el.w / 2, el.h / 2) - i)) || undefined, fill, ...line })];
}

/** Zeichnet das Ornament unverzerrt und mittig in seinen Rahmen. */
export function ornamentNodes(el: OrnamentElement): Node[] {
  const art = artOf(el);
  if (!art) return [hitArea(el)];
  const k = Math.min(el.w / art.w, el.h / art.h);
  const x = el.x + (el.w - art.w * k) / 2, y = el.y + (el.h - art.h * k) / 2;
  const k6 = Math.round(k * 1e6) / 1e6;
  return [hitArea(el), h("g", { transform: el.flip ? `matrix(${-k6} 0 0 ${k6} ${n(x + art.w * k)} ${n(y)})` : `matrix(${k6} 0 0 ${k6} ${n(x)} ${n(y)})` },
    art.parts.map((p) => h("path", { d: p.d, transform: p.m ? `matrix(${p.m.join(" ")})` : undefined, ...(p.stroke ? { fill: "none", stroke: el.color, "stroke-width": p.stroke, "stroke-linecap": "round", "stroke-linejoin": "round" } : { fill: el.color, "fill-rule": p.evenodd ? "evenodd" : undefined }) })))];
}

function contentNodes(el: Element, ctx: RenderContext): Node[] {
  switch (el.type) {
    case "photo": return photoNodes(el, ctx);
    case "text": return [hitArea(el), ...lineNodes(el, ctx)];
    case "shape": return shapeNodes(el, ctx);
    case "ornament": return ornamentNodes(el);
  }
}

export function elementNode(el: Element, ctx: RenderContext): Node {
  return h("g", {
    "data-el": el.id, opacity: el.opacity < 1 ? el.opacity : undefined,
    transform: el.rotation ? `rotate(${n(el.rotation)} ${n(el.x + el.w / 2)} ${n(el.y + el.h / 2)})` : undefined,
  }, contentNodes(el, ctx));
}

/** Elemente der Gegenseite, die über den Falz hereinragen; eigene Kennungen, weil sie dort ein zweites Mal stehen */
export const guestNode = (list: Element[], dx: number, ctx: RenderContext): Node => h("g", { transform: `translate(${n(dx)} 0)` }, list.map((el) => elementNode(el, { ...ctx, scope: `${ctx.scope}-n` })));

/**
 * Buchrücken zwischen Rück- und Titelseite, Ursprung an seiner linken Kante. Elemente, die über den Falz laufen, ziehen sich auch über ihn.
 * `under` lässt die Farbe unter die Nachbarseiten reichen, damit an den Kanten kein Papier durchscheint.
 */
export function spineNodes(back: Page, front: Page, style: BookStyle, ctx: RenderContext, under = 0.3): Node[] {
  const c = ctx.print.cover;
  if (!c || c.spine <= 0) return [];
  const id = `${ctx.scope}-spine`;
  const area = bleedRect(ctx.print);
  const fill = spineColor(ctx.print, front.background, style);
  const plain = spineText(ctx.print, style);
  // Die Titelfarbe des Stils gilt nur, solange sie auf dem Rücken lesbar ist.
  const text = plain && { ...plain, color: legible(plain.color, { type: "color", color: fill }) };
  const from = (p: Page, dx: number, side: "below" | "above") => { const list = p.elements.filter((e) => e.across === side); return list.length ? [guestNode(list, dx, { ...ctx, scope: id })] : []; };
  return [
    h("rect", { "data-spine": "", x: -under, y: area.y, width: c.spine + 2 * under, height: area.h, fill }),
    h("defs", {}, [h("clipPath", { id }, [h("rect", { x: 0, y: area.y, width: c.spine, height: area.h })])]),
    h("g", { "clip-path": `url(#${id})` }, [...from(back, -ctx.print.width, "below"), ...from(front, c.spine, "below"), ...from(back, -ctx.print.width, "above"), ...from(front, c.spine, "above"), ...(text ? [elementNode(text, ctx)] : [])]),
  ];
}

function paperNodes(page: Page, ctx: RenderContext): Node[] {
  const area = bleedRect(ctx.print);
  const nodes = backgroundNodes(page.background, area, ctx, page.id);
  if (!ctx.paperInset) return nodes;
  const id = `${ctx.scope}-paper-${page.id}`;
  return [h("defs", {}, [h("clipPath", { id }, [h("rect", { x: ctx.paperInset, y: area.y, width: area.w, height: area.h })])]), h("g", { "clip-path": `url(#${id})` }, nodes)];
}

export const pageNodes = (page: Page, ctx: RenderContext, guests: Guests | null = null): Node[] => [
  ...paperNodes(page, ctx),
  ...(guests?.below.length ? [guestNode(guests.below, guests.dx, ctx)] : []),
  ...page.elements.map((el) => elementNode(el, ctx)),
  ...(guests?.above.length ? [guestNode(guests.above, guests.dx, ctx)] : []),
];
