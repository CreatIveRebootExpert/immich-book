import { artSchema } from "../book/schema";
import type { Art, ArtPart } from "./ornaments";

type M = [number, number, number, number, number, number];
const ONE: M = [1, 0, 0, 1, 0, 0];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const nums = (s: string | undefined) => (s?.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
const rad = Math.PI / 180;

function matrix(text: string | undefined): M {
  let m = ONE;
  for (const [, name, args] of (text ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = nums(args);
    if (name === "matrix" && v.length === 6) m = mul(m, v as M);
    if (name === "translate") m = mul(m, [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]);
    if (name === "scale") m = mul(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
    if (name === "rotate") {
      const c = Math.cos((v[0] ?? 0) * rad), s = Math.sin((v[0] ?? 0) * rad), x = v[1] ?? 0, y = v[2] ?? 0;
      m = mul(m, mul([1, 0, 0, 1, x, y], mul([c, s, -s, c, 0, 0], [1, 0, 0, 1, -x, -y])));
    }
    if (name === "skewX") m = mul(m, [1, 0, Math.tan((v[0] ?? 0) * rad), 1, 0, 0]);
    if (name === "skewY") m = mul(m, [1, Math.tan((v[0] ?? 0) * rad), 0, 1, 0, 0]);
  }
  return m;
}

const ellipse = (cx: number, cy: number, rx: number, ry: number) => (rx > 0 && ry > 0 ? `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z` : "");
function outline(tag: string, a: Record<string, string>): string {
  const v = (k: string) => nums(a[k])[0] ?? 0;
  switch (tag) {
    case "path": return a.d ?? "";
    case "circle": return ellipse(v("cx"), v("cy"), v("r"), v("r"));
    case "ellipse": return ellipse(v("cx"), v("cy"), v("rx"), v("ry"));
    case "line": return `M${v("x1")} ${v("y1")}L${v("x2")} ${v("y2")}`;
    case "polygon": case "polyline": { const p = nums(a.points); return p.length < 4 ? "" : `M${p.slice(0, 2).join(" ")}L${p.slice(2, p.length - (p.length % 2)).join(" ")}${tag === "polygon" ? "z" : ""}`; }
    case "rect": {
      const [x, y, w, h] = ["x", "y", "width", "height"].map(v);
      const r = Math.min(v("rx") || v("ry"), w / 2, h / 2);
      if (w <= 0 || h <= 0) return "";
      return r ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${x} ${y}h${w}v${h}h${-w}z`;
    }
    default: return "";
  }
}

type Look = { fill: string; stroke: string; width: number; evenodd: boolean; hidden: boolean };
const HIDDEN = new Set(["defs", "clipPath", "mask", "symbol", "pattern", "marker", "metadata", "title", "desc", "style", "script", "foreignObject", "text", "filter", "linearGradient", "radialGradient"]);
const declarations = (css: string) => Object.fromEntries(css.split(";").flatMap((d) => { const i = d.indexOf(":"); return i < 0 ? [] : [[d.slice(0, i).trim(), d.slice(i + 1).trim()]]; }));

/**
 * Liest aus einer SVG-Datei nur die Umrisse. Farben, Bilder, Skripte und Verweise entfallen,
 * daher kann eine fremde Datei weder etwas nachladen noch ausführen.
 */
export function svgToArt(source: string, name = "Eigene Grafik"): Art {
  if (source.length > 1_000_000) throw new Error("Die SVG-Datei ist größer als 1 MB.");
  const text = source.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<\?[\s\S]*?\?>/g, "");
  const classes = new Map<string, Record<string, string>>();
  for (const [, css] of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g))
    for (const [, names, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      for (const s of names.split(",")) { const c = /^\s*\.([\w-]+)\s*$/.exec(s)?.[1]; if (c) classes.set(c, { ...classes.get(c), ...declarations(body) }); }

  const parts: ArtPart[] = [];
  let box: number[] | null = null;
  const stack: { m: M; look: Look; tag: string }[] = [{ m: ONE, tag: "", look: { fill: "#000", stroke: "none", width: 1, evenodd: false, hidden: false } }];
  for (const [, close, rawTag, rawAttrs, self] of text.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*?)(\/?)>/g)) {
    const tag = rawTag.replace(/^svg:/, "");
    if (close) { const at = stack.findLastIndex((s) => s.tag === tag); if (at > 0) stack.length = at; continue; }
    const a: Record<string, string> = Object.fromEntries([...rawAttrs.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, k, x, y]) => [k, x ?? y]));
    const css: Record<string, string> = { ...a, ...Object.assign({}, ...(a.class ?? "").split(/\s+/).map((c) => classes.get(c) ?? {})), ...declarations(a.style ?? "") };
    if (tag === "svg" && !box) {
      const view = nums(a.viewBox);
      box = view.length === 4 ? view : [0, 0, nums(a.width)[0] ?? 0, nums(a.height)[0] ?? 0];
    }
    const up = stack.at(-1)!;
    const own = css.fill && css.fill !== "inherit" ? css.fill : up.look.fill;
    const look: Look = {
      fill: own, stroke: css.stroke && css.stroke !== "inherit" ? css.stroke : up.look.stroke, width: css["stroke-width"] ? (nums(css["stroke-width"])[0] ?? 1) : up.look.width,
      evenodd: css["fill-rule"] ? css["fill-rule"] === "evenodd" : up.look.evenodd, hidden: up.look.hidden || HIDDEN.has(tag) || css.display === "none" || css.visibility === "hidden",
    };
    const m = mul(up.m, matrix(a.transform));
    const d = look.hidden ? "" : outline(tag, a).trim();
    if (d) {
      const at = box ? mul([1, 0, 0, 1, -box[0], -box[1]], m) : m;
      const place = at.every((v, i) => v === ONE[i]) ? {} : { m: at.map((v) => Math.round(v * 1e5) / 1e5) };
      if (look.fill !== "none" && tag !== "line") parts.push({ d, ...place, ...(look.evenodd ? { evenodd: true } : {}) });
      if (look.stroke !== "none" && look.width > 0) parts.push({ d, ...place, stroke: look.width });
    }
    if (!self) stack.push({ m, look, tag });
  }
  if (!box) throw new Error("Das ist keine SVG-Datei.");
  if (!(box[2] > 0 && box[3] > 0)) throw new Error("In der SVG-Datei fehlen Maße (viewBox oder width und height).");
  if (!parts.length) throw new Error("In der SVG-Datei sind keine Formen. Text bitte vorher in Pfade umwandeln.");
  const r = artSchema.safeParse({ name: name.slice(0, 80), w: box[2], h: box[3], parts });
  if (!r.success) throw new Error(r.error.issues[0].path.includes("d") ? "Die SVG-Datei enthält ungültige oder zu lange Pfade." : r.error.issues[0].message.startsWith("Die ") ? r.error.issues[0].message : "Die Grafik ist zu umfangreich. Bitte vereinfachen.");
  return r.data;
}
