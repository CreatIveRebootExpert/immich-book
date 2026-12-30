import { bleedRect, overlaps, type Rect, type Side } from "../book/geometry";
import { bend, onCurve, turns, unwrap, type Trip, type TripPlan } from "../book/trip";
import type { BookStyle, Element, OrnamentElement, PrintSettings } from "../book/types";
import { drawMap } from "../geo/draw";
import type { World } from "../geo/world";
import { dateRange } from "../layout/chapters";
import { FALLBACK, layoutText, type GetMetrics } from "../render/text";
import { roleText } from "./apply";
import { frameInsets, makeFrame, styleFrame } from "./frames";
import { landColors } from "./landscape";
import { buildDesign } from "./layouts";
import { transportId } from "./transport";

type XY = { x: number; y: number };
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Zusammen mit Überschrift und Linien bleibt die Seite unter 100 Elementen. */
const MAX_ICONS = 39, MAX_LABELS = 39;
/** Längster Pfad der Karte; sie steht im gespeicherten Buch. */
const MAX_PATH = 32_000;
/** So viel Grad zeigt die Karte mindestens, darunter wären die Umrisse zu grob. */
const MIN_DEGREES = 0.15;

const mercator = (lat: number) => { const f = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180; return (-Math.log(Math.tan(Math.PI / 4 + f / 2)) * 180) / Math.PI; };
const latitude = (y: number) => (Math.atan(Math.exp((-y * Math.PI) / 180)) * 360) / Math.PI - 90;
const around = (p: XY, w: number, h = w): Rect => ({ x: p.x - w / 2, y: p.y - h / 2, w, h });
/** Teil einer quadratischen Kurve zwischen t0 und t1 als Pfad */
function part(a: XY, c: XY, b: XY, t0: number, t1: number): string {
  const p = onCurve(a, c, b, t0), q = onCurve(a, c, b, t1);
  const m = (k: "x" | "y") => (1 - t0) * (1 - t1) * a[k] + ((1 - t0) * t1 + t0 * (1 - t1)) * c[k] + t0 * t1 * b[k];
  return `M${r2(p.x)} ${r2(p.y)}Q${r2(m("x"))} ${r2(m("y"))} ${r2(q.x)} ${r2(q.y)}`;
}

/** Seite mit der Reiseroute: Orte lagerichtig auf einer Karte mit Landschaftsfarben im Ton des Buchstils, dazwischen Bögen mit dem Verkehrsmittel. Ein Rahmen fasst die Karte ein, ohne füllt sie die ganze Seite. Die Karte trägt keine Namen außer denen der Sammelspots. Ohne `world` bleibt der Grund leer. */
export function routePage(o: { plan: TripPlan; world?: World | null; print: PrintSettings; side: Side; style: BookStyle; /** Ohne Angabe passend zum Buchstil */ frame?: Trip["frame"]; metrics?: GetMetrics; makeId: () => string }): Element[] {
  const { plan, print, style, makeId } = o;
  const k = Math.min(print.width, print.height) / 210;
  let safe: Rect = { x: 0, y: 0, w: 0, h: 0 }, bottom = 0;
  const { right: elements } = buildDesign({
    design: { id: "route", name: "", hint: "", spread: false, photos: 0, texts: ["overline", "title"], draw(_, p) { safe = p.safe; bottom = p.stack({ ...p.safe, h: p.safe.h * 0.25 }, "center", ["overline", "title"]); } },
    photos: [], texts: { overline: dateRange(plan.visits.flatMap((v) => v.photos)), title: "Unsere Route" }, print, style, side: o.side, makeId, metrics: o.metrics,
  });

  const lons = unwrap(plan.stops.map((s) => s.lon));
  const raw = new Map(plan.stops.map((s, i): [string, XY] => [s.id, { x: lons[i], y: mercator(s.lat) }]));
  const turn = turns(plan.legs);
  const bows = plan.legs.map((l, i) => { const a = raw.get(l.from.stop.id)!, b = raw.get(l.to.stop.id)!; return { a, b, c: bend(a, b, turn[i]) }; });
  const all = [...raw.values(), ...bows.flatMap(({ a, b, c }) => [0.25, 0.5, 0.75].map((t) => onCurve(a, c, b, t)))];
  const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x)), y0 = Math.min(...all.map((p) => p.y)), y1 = Math.max(...all.map((p) => p.y));
  const top = bottom + 6 * k, pad = 9 * k;
  const outer: Rect = { x: safe.x, y: top, w: safe.w, h: safe.y + safe.h - top };
  const frame = !o.world || o.frame === "none" ? null : makeFrame(style, o.frame ?? styleFrame(style), outer);
  const edges = frame ? frameInsets(outer, frame) : { x: 0, y: 0, width: 0 };
  const box: Rect = { x: outer.x + edges.x, y: outer.y + edges.y, w: outer.w - 2 * edges.x, h: outer.h - 2 * edges.y };
  const scale = Math.min((box.w - 2 * pad) / Math.max(x1 - x0, MIN_DEGREES), (box.h - 2 * pad) / Math.max(y1 - y0, MIN_DEGREES));
  const place = (p: XY): XY => ({ x: box.x + box.w / 2 + (p.x - (x0 + x1) / 2) * scale, y: box.y + box.h / 2 + (p.y - (y0 + y1) / 2) * scale });

  const map = o.world ? background(o.world) : [];
  function background(world: World): Element[] {
    // Die Karte reicht ein Stück unter den Rahmen, ohne Rahmen über den Beschnitt hinaus.
    const grow = frame ? edges.width * 0.35 : 1, base = frame ? box : bleedRect(print);
    const area: Rect = { x: r2(base.x - grow), y: r2(base.y - grow), w: r2(base.w + 2 * grow), h: r2(base.h + 2 * grow) };
    const back = (x: number, y: number) => ({ lon: (x - box.x - box.w / 2) / scale + (x0 + x1) / 2, lat: latitude((y - box.y - box.h / 2) / scale + (y0 + y1) / 2) });
    const a = back(area.x, area.y), b = back(area.x + area.w, area.y + area.h);
    const d = drawMap(world, { area, k, at: (lon, lat) => { const p = place({ x: lon, y: mercator(lat) }); return [p.x, p.y]; }, back, lon: [a.lon, b.lon], lat: [b.lat, a.lat], keep: plan.stops.map((s, i) => ({ lon: lons[i], lat: s.lat })) }, MAX_PATH);
    // Farben nur aus dem Stil oder `landColors`: So färbt `restyle` die Karte bei einem Stilwechsel mit um.
    const c = landColors(style), sea = `M0 0h${area.w}v${area.h}h${-area.w}Z${d.land}`;
    const layer = (name: string, color: string, opacity: number, parts: { d: string; stroke?: number }[]): OrnamentElement[] => {
      const drawn = parts.filter((p) => p.d).map((p) => (p.stroke ? { d: p.d, stroke: r2(p.stroke * k) } : { d: p.d, evenodd: true }));
      return drawn.length ? [{ id: makeId(), type: "ornament", ornament: "own", art: { name, w: area.w, h: area.h, parts: drawn }, ...area, rotation: 0, opacity, across: "no", color, flip: false }] : [];
    };
    return [
      { id: makeId(), type: "shape", shape: "rect", ...area, rotation: 0, opacity: 1, across: "no", fill: c.land, stroke: c.land, strokeWidth: 0, dashed: false, radius: 0, frame: null },
      ...layer("Wüste", c.desert, 1, [{ d: d.desert }]),
      ...layer("Wald", c.forest, 1, [{ d: d.forest }]),
      ...layer("Gebirge", c.mountain, 1, [{ d: d.mountain }]),
      ...layer("Eis", c.ice, 1, [{ d: d.ice }]),
      ...layer("Grenzen", style.colors.paper, 0.8, [{ d: d.borders, stroke: 0.3 }]),
      // Das Meer deckt ab, was die gröberen Landschaften über die Küste ragen.
      ...layer("Gewässer", c.sea, 1, [{ d: sea }, { d: d.water }, { d: d.rivers, stroke: 0.3 }]),
      ...layer("Küste", c.shore, 1, [{ d: d.land, stroke: 0.25 }]),
      ...(frame ? [{ id: makeId(), type: "shape" as const, shape: "rect" as const, x: r2(outer.x), y: r2(outer.y), w: r2(outer.w), h: r2(outer.h), rotation: 0, opacity: 1, across: "no" as const, fill: null, stroke: frame.color, strokeWidth: 0, dashed: false, radius: 0, frame }] : []),
    ];
  }

  const dot = 1.5 * k, size = 7 * k;
  const dots = new Map([...raw].map(([id, p]) => [id, place(p)]));
  const taken: Rect[] = [...dots.values()].map((p) => around(p, 2 * dot + 0.6 * k));
  const free = (r: Rect) => !taken.some((t) => overlaps(t, r));

  // Die längsten Strecken bekommen ihr Icon zuerst; wo keins hinpasst, läuft die Linie durch.
  const lines = bows.map(({ a, b, c }, i) => { const l = { a: place(a), b: place(b), c: place(c) }; return { ...l, leg: plan.legs[i], length: Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y), gap: null as [number, number] | null }; });
  const icons: Element[] = [];
  for (const l of [...lines].sort((p, q) => q.length - p.length)) {
    if (icons.length >= MAX_ICONS || l.length < size * 1.8) break;
    const t = [0.5, 0.4, 0.6, 0.3, 0.7].find((t) => free(around(onCurve(l.a, l.c, l.b, t), size + k)));
    if (t === undefined) continue;
    const r = around(onCurve(l.a, l.c, l.b, t), size), half = Math.min(0.28, (size * 0.72) / l.length);
    l.gap = [Math.max(0, t - half), Math.min(1, t + half)];
    taken.push(around(onCurve(l.a, l.c, l.b, t), size + k));
    icons.push({ id: makeId(), type: "ornament", ornament: transportId(l.leg.mode), art: null, x: r2(r.x), y: r2(r.y), w: r2(size), h: r2(size), rotation: 0, opacity: 1, across: "no", color: style.colors.accent, flip: false });
  }

  const local = (p: XY): XY => ({ x: p.x - box.x, y: p.y - box.y });
  /** Die Schilder reichen bis hinter die Überschrift, ihre Fläche beginnt deshalb weiter oben. */
  const under = (p: XY): XY => ({ x: p.x - safe.x, y: p.y - safe.y });
  const circle = (p: XY, r: number) => `M${r2(p.x - r)} ${r2(p.y)}a${r2(r)} ${r2(r)} 0 1 0 ${r2(2 * r)} 0a${r2(r)} ${r2(r)} 0 1 0 ${r2(-2 * r)} 0Z`;
  const route = (from: (p: XY) => XY) => lines.map((l) => { const [a, c, b] = [l.a, l.c, l.b].map(from); return l.gap ? part(a, c, b, 0, l.gap[0]) + part(a, c, b, l.gap[1], 1) : part(a, c, b, 0, 1); }).join("");
  const d = route(local);
  const points = [...dots.values()].map((p) => circle(local(p), dot)).join("");
  elements.push({ id: makeId(), type: "ornament", ornament: "own", art: { name: "Reiseroute", w: r2(box.w), h: r2(box.h), parts: [...(d ? [{ d, stroke: r2(0.5 * k) }] : []), { d: points }] }, x: r2(box.x), y: r2(box.y), w: r2(box.w), h: r2(box.h), rotation: 0, opacity: 1, across: "no", color: style.colors.accent, flip: false }, ...icons);

  // Namen dort, wo Platz ist und möglichst keine Linie läuft; Orte mit vielen Fotos zuerst.
  const track = lines.flatMap((l) => Array.from({ length: 21 }, (_, i) => onCurve(l.a, l.c, l.b, i / 20)));
  const named = new Set<string>(), labels: Element[] = [], plates: string[] = [];
  const addPlate = (t: Rect, dx: number, dy: number) => {
    const p0 = under({ x: t.x - dx, y: t.y - dy }), r = r2(Math.min(1.2 * k, t.h / 2)), pw = r2(t.w + 2 * dx - 2 * r), ph = r2(t.h + 2 * dy - 2 * r);
    plates.push(`M${r2(p0.x + r)} ${r2(p0.y)}h${pw}a${r} ${r} 0 0 1 ${r} ${r}v${ph}a${r} ${r} 0 0 1 ${-r} ${r}h${-pw}a${r} ${r} 0 0 1 ${-r} ${-r}v${-ph}a${r} ${r} 0 0 1 ${r} ${-r}z`);
  };
  const head = elements.flatMap((el) => {
    if (el.type !== "text") return [];
    const { lines, height } = layoutText(el, o.metrics?.(el.font, el.bold, el.italic) ?? FALLBACK);
    return [{ x0: el.x + Math.min(...lines.map((l) => l.x)), x1: el.x + Math.max(...lines.map((l) => l.x + l.width)), y0: el.y, y1: el.y + height }];
  });
  if (head.length && !frame) {
    const [hx0, hy0] = [Math.min(...head.map((t) => t.x0)), Math.min(...head.map((t) => t.y0))];
    addPlate({ x: hx0, y: hy0, w: Math.max(...head.map((t) => t.x1)) - hx0, h: Math.max(...head.map((t) => t.y1)) - hy0 }, 5 * k, 2.5 * k);
  }
  const photos = (s: TripPlan["stops"][number]) => s.spots.reduce((n, x) => n + x.photos.length, 0);
  for (const s of [...plan.stops].sort((a, b) => photos(b) - photos(a))) {
    if (named.size >= MAX_LABELS) break;
    if (!s.name || named.has(s.name)) continue;
    const el = roleText(makeId(), style, "caption", { x: 0, y: 0, w: box.w, h: 50 }, s.name, { align: "left", hyphenate: false });
    const text = layoutText(el, o.metrics?.(el.font, el.bold, el.italic) ?? FALLBACK);
    if (text.lines.length > 1) continue;
    const w = Math.ceil(text.lines[0].width * 10) / 10 + 0.6, h = Math.ceil(text.height * 10) / 10 + 0.2;
    const p = dots.get(s.id)!, off = dot + 1.2 * k;
    const spots = [[off, -h / 2], [-off - w, -h / 2], [-w / 2, off], [-w / 2, -off - h], [off * 0.7, off * 0.7], [-off * 0.7 - w, off * 0.7], [off * 0.7, -off * 0.7 - h], [-off * 0.7 - w, -off * 0.7 - h]]
      .map(([x, y]): Rect => ({ x: r2(p.x + x), y: r2(p.y + y), w: r2(w), h: r2(h) }))
      .filter((r) => r.x >= box.x && r.y >= box.y && r.x + r.w <= box.x + box.w && r.y + r.h <= box.y + box.h && free(r));
    if (!spots.length) continue;
    const crossed = (r: Rect) => track.filter((q) => q.x > r.x && q.x < r.x + r.w && q.y > r.y && q.y < r.y + r.h).length;
    const best = spots.reduce((a, b) => (crossed(b) < crossed(a) ? b : a));
    taken.push(best);
    named.add(s.name);
    labels.push({ ...el, ...best });
    addPlate(best, 0.8 * k, 0.3 * k);
  }
  // Grund in Papierfarbe hinter Überschrift, Namen, Linien und Icons: So bleiben sie auf jeder Landschaft lesbar.
  for (const i of icons) plates.push(circle(under({ x: i.x + i.w / 2, y: i.y + i.h / 2 }), size * 0.62));
  for (const p of dots.values()) plates.push(circle(under(p), dot + 0.5 * k));
  const edge = route(under);
  const plate: Element[] = map.length ? [{ id: makeId(), type: "ornament", ornament: "own", art: { name: "Namensschilder", w: r2(safe.w), h: r2(safe.h), parts: [...(edge ? [{ d: edge, stroke: r2(1.5 * k) }] : []), { d: plates.join("") }] }, x: r2(safe.x), y: r2(safe.y), w: r2(safe.w), h: r2(safe.h), rotation: 0, opacity: 0.8, across: "no", color: style.colors.paper, flip: false }] : [];
  return [...map, ...plate, ...elements, ...labels];
}
