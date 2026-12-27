import { bleedRect, cropRect, ptToMm, type Rect } from "../book/geometry";
import type { Asset, Background, Effects, Element, Page, PhotoElement, PrintSettings, TextElement } from "../book/types";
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

function photoNodes(el: PhotoElement, ctx: RenderContext): Node[] {
  const box = { x: el.x, y: el.y, width: el.w, height: el.h, rx: Math.min(el.radius, el.w / 2, el.h / 2) || undefined };
  const out: Node[] = [];
  const asset = el.assetId ? ctx.assets[el.assetId] : undefined;
  const src = asset && ctx.image(asset.id, el.effects, el.id);
  if (asset && src) {
    const id = `${ctx.scope}-c-${el.id}`;
    out.push(h("defs", {}, [h("clipPath", { id }, [h("rect", box)])]), h("g", { "clip-path": `url(#${id})` }, [imageNode(src, cropRect(asset, el, el.crop), el)]));
  } else {
    out.push(h("rect", { ...box, fill: "#e5e2dc" }));
  }
  if (el.border.width > 0) {
    const b = Math.min(el.border.width, el.w / 2, el.h / 2);
    out.push(h("rect", { x: el.x + b / 2, y: el.y + b / 2, width: el.w - b, height: el.h - b, rx: Math.max(0, el.radius - b / 2) || undefined, fill: "none", stroke: el.border.color, "stroke-width": b }));
  }
  return out;
}

function textNodes(el: TextElement, ctx: RenderContext): Node[] {
  const layout = layoutText(el, ctx.metrics(el.font, el.bold, el.italic) ?? FALLBACK);
  const size = ptToMm(el.sizePt);
  return [
    // Unsichtbare Fläche, damit der ganze Rahmen anklickbar ist
    h("rect", { x: el.x, y: el.y, width: el.w, height: el.h, fill: "none", "pointer-events": "all" }),
    ...layout.lines.filter((l) => l.text).map((l) =>
      h("text", {
        x: n(el.x + l.x), y: n(el.y + l.y), fill: el.color, "font-family": `'${el.font.replace(/['\\]/g, "")}'`, "font-size": n(size),
        "font-weight": el.bold ? 700 : 400, "font-style": el.italic ? "italic" : undefined, "letter-spacing": el.letterSpacing ? n(el.letterSpacing * size) : undefined,
        "text-rendering": "geometricPrecision", "xml:space": "preserve", class: "fb-text",
      }, l.text),
    ),
  ];
}

export function elementNode(el: Element, ctx: RenderContext): Node {
  return h("g", {
    "data-el": el.id, opacity: el.opacity < 1 ? el.opacity : undefined,
    transform: el.rotation ? `rotate(${n(el.rotation)} ${n(el.x + el.w / 2)} ${n(el.y + el.h / 2)})` : undefined,
  }, el.type === "photo" ? photoNodes(el, ctx) : textNodes(el, ctx));
}

export const pageNodes = (page: Page, ctx: RenderContext): Node[] => [
  ...backgroundNodes(page.background, bleedRect(ctx.print), ctx, page.id),
  ...page.elements.map((el) => elementNode(el, ctx)),
];
