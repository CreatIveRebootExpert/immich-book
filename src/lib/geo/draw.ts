import type { Rect } from "../book/geometry";
import { coverRings, type Cover } from "./cover";
import type { Shape, World } from "./world";

type XY = [x: number, y: number];
/** Ausschnitt: `at` rechnet Grad in Millimeter um, `back` zurück, `lon` und `lat` sind die sichtbaren Bereiche. */
export type View = { area: Rect; k: number; at: (lon: number, lat: number) => XY; back: (x: number, y: number) => { lon: number; lat: number }; lon: [number, number]; lat: [number, number]; keep: { lon: number; lat: number }[] };
export type MapPaths = Record<Cover, string> & { land: string; water: string; rivers: string; borders: string };

/** Schneidet einen Ring am Rechteck ab (Sutherland-Hodgman). */
function clipRing(ring: XY[], { x, y, w, h }: Rect): XY[] {
  const sides: [axis: 0 | 1, at: number, sign: 1 | -1][] = [[0, x, 1], [0, x + w, -1], [1, y, 1], [1, y + h, -1]];
  let out = ring;
  for (const [axis, at, sign] of sides) {
    const list = out;
    out = [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i], q = list[(i + list.length - 1) % list.length];
      const pin = (p[axis] - at) * sign >= 0, qin = (q[axis] - at) * sign >= 0;
      if (pin !== qin) { const t = (at - q[axis]) / (p[axis] - q[axis]); out.push([q[0] + t * (p[0] - q[0]), q[1] + t * (p[1] - q[1])]); }
      if (pin) out.push(p);
    }
    if (!out.length) return out;
  }
  return out;
}
/** Teile einer Linie im Rechteck; an der Kante darf sie ein Stück überstehen, den Rest schneidet die Seite ab. */
function clipLine(line: XY[], { x, y, w, h }: Rect): XY[][] {
  const out: XY[][] = [];
  let open: XY[] | null = null;
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    let t0 = 0, t1 = 1;
    for (const [axis, lo, hi] of [[0, x, x + w], [1, y, y + h]] as const) {
      const d = q[axis] - p[axis];
      if (!d) { if (p[axis] < lo || p[axis] > hi) t1 = -1; continue; }
      const a = (lo - p[axis]) / d, b = (hi - p[axis]) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 >= t1) { open = null; continue; }
    const on = (t: number): XY => [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
    if (!open || t0 > 0) out.push((open = [on(t0)]));
    open.push(on(t1));
    if (t1 < 1) open = null;
  }
  return out;
}

/** Lässt Punkte weg, die näher als `step` am vorigen liegen. */
function thin(pts: XY[], step: number): XY[] {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) if (Math.hypot(pts[i][0] - out.at(-1)![0], pts[i][1] - out.at(-1)![1]) >= step) out.push(pts[i]);
  if (pts.length > 1) out.push(pts.at(-1)!);
  return out;
}
const size = (ring: XY[]) => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** Rundet Ecken ab (Chaikin). */
const soften = (ring: XY[]) => ring.flatMap((p, i): XY[] => { const q = ring[(i + 1) % ring.length]; return [[p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]]; });
/** Ausdehnung einer Linie */
const reach = (pts: XY[]) => Math.max(...([0, 1] as const).map((i) => pts.reduce((m, p) => Math.max(m, p[i]), -Infinity) - pts.reduce((m, p) => Math.min(m, p[i]), Infinity)));

/** Pfad mit Abständen statt Orten, das ist viel kürzer. */
function path(pts: XY[], close: boolean): string {
  let x = Math.round(pts[0][0] * 10), y = Math.round(pts[0][1] * 10), d = `M${x / 10} ${y / 10}`, drawn = 0;
  for (const p of pts.slice(1)) {
    const nx = Math.round(p[0] * 10), ny = Math.round(p[1] * 10);
    if (nx === x && ny === y) continue;
    d += `${drawn++ ? " " : "l"}${(nx - x) / 10} ${(ny - y) / 10}`;
    x = nx; y = ny;
  }
  return drawn < (close ? 2 : 1) ? "" : close ? `${d}Z` : d;
}

/** Inseln unter dieser Fläche in mm² bleiben, wenn dort ein Sammelspot liegt, und werden feiner gezeichnet. */
const SMALL = 60;

/** Zeichnet den Ausschnitt; `limit` begrenzt die Länge jedes Pfads, notfalls wird gröber gezeichnet. */
export function drawMap(world: World, view: View, limit: number): MapPaths {
  const { area, k } = view;
  const local = (p: XY): XY => [p[0] - area.x, p[1] - area.y];
  const frame: Rect = { x: 0, y: 0, w: area.w, h: area.h };
  /** Umgerechnet und zugeschnitten, bei Bedarf auch die Nachbarkopien der Welt */
  const pieces = (shapes: Shape[], ring: boolean) => shapes.flatMap((s) => [-720, -360, 0, 360, 720].flatMap((turn) => {
    const [x0, y0, x1, y1] = s.box;
    if (x1 + turn < view.lon[0] || x0 + turn > view.lon[1] || y1 < view.lat[0] || y0 > view.lat[1]) return [];
    const pts: XY[] = [];
    for (let i = 0; i < s.pts.length; i += 2) pts.push(local(view.at(s.pts[i] + turn, s.pts[i + 1])));
    const wanted = ring && view.keep.some((p) => p.lon >= x0 + turn && p.lon <= x1 + turn && p.lat >= y0 && p.lat <= y1);
    return (ring ? [clipRing(pts, frame)] : clipLine(pts, frame)).filter((p) => p.length > 1).map((pts) => ({ pts, wanted: wanted && size(pts) < SMALL * k * k }));
  }));
  const draw = (list: { pts: XY[]; wanted: boolean }[], ring: boolean, smallest: number, limit: number, fine = 0.25): string => {
    for (let step = fine * k, min = smallest * k * k; ; step *= 1.5, min *= 1.8) {
      const d = list.filter((p) => (ring ? p.wanted || size(p.pts) >= min : reach(p.pts) >= step * 2)).map((p) => path(thin(p.pts, p.wanted ? step * 0.6 : step), ring)).join("");
      if (d.length <= limit) return d;
    }
  };
  const covers = world.cover && coverRings(world.cover, area, k, view.back);
  const cover = (c: Cover) => (covers ? draw(covers[c].map((pts) => ({ pts: soften(pts), wanted: false })), true, 5, limit / 2, 0.45) : "");
  return {
    land: draw([...pieces(world.land, true), ...pieces(world.holes, true)], true, 0.12, limit), water: draw(pieces(world.lakes, true), true, 1.2, limit / 2),
    rivers: draw(pieces(world.rivers, false), false, 0, limit / 2), borders: draw(pieces(world.borders, false), false, 0, limit / 2),
    forest: cover("forest"), desert: cover("desert"), mountain: cover("mountain"), ice: cover("ice"),
  };
}
