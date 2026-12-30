import type { CoverGrid } from "./cover";

/*
 * Weltkarte aus Natural Earth (gemeinfrei), gebaut von scripts/weltkarte.mjs. Sie beantwortet, ob zwei Orte
 * auf derselben Landmasse liegen, und liefert die Umrisse für die Routenseite. Genau auf etwa 200 Meter.
 */

export type RawWorld = Record<"land" | "holes" | "lakes" | "rivers" | "borders", number[][]> & { /** Landmassen mit Brücke, Damm oder Tunnel */ links: [number, number][] };
/** Linie oder Ring als Folge lon, lat in Grad */
export type Shape = { pts: Float64Array; box: [x0: number, y0: number, x1: number, y1: number] };
export type World = { land: Shape[]; holes: Shape[]; lakes: Shape[]; rivers: Shape[]; borders: Shape[]; mass: number[]; found: Map<string, number | null>; /** Landschaft für die Farben der Karte */ cover: CoverGrid | null };
type Point = { lat: number; lon: number };

function unpack(list: number[]): Shape {
  const pts = new Float64Array(list.length);
  const box: Shape["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  let x = 0, y = 0;
  for (let i = 0; i < list.length; i += 2) {
    x += list[i]; y += list[i + 1];
    pts[i] = x / 1000; pts[i + 1] = y / 1000;
    box[0] = Math.min(box[0], pts[i]); box[1] = Math.min(box[1], pts[i + 1]); box[2] = Math.max(box[2], pts[i]); box[3] = Math.max(box[3], pts[i + 1]);
  }
  return { pts, box };
}

export function readWorld(raw: RawWorld, cover: CoverGrid | null = null): World {
  const mass = raw.land.map((_, i) => i);
  const root = (i: number): number => (mass[i] === i ? i : root(mass[i]));
  for (const [a, b] of raw.links) mass[root(a)] = root(b);
  return {
    land: raw.land.map(unpack), holes: raw.holes.map(unpack), lakes: raw.lakes.map(unpack), rivers: raw.rivers.map(unpack), borders: raw.borders.map(unpack),
    mass: mass.map((_, i) => root(i)), found: new Map(), cover,
  };
}

function inside({ pts }: Shape, x: number, y: number): boolean {
  let odd = false;
  for (let a = 0, b = pts.length - 2; a < pts.length; b = a, a += 2)
    if (pts[a + 1] > y !== pts[b + 1] > y && x < ((pts[b] - pts[a]) * (y - pts[a + 1])) / (pts[b + 1] - pts[a + 1]) + pts[a]) odd = !odd;
  return odd;
}

const KM_PER_DEGREE = 111.2;
/** Häfen, Strände und Brücken liegen durch die vereinfachte Küste oft knapp im Wasser. */
const SHORE_KM = 3;

/** Landmasse, auf der ein Ort liegt; null auf See */
export function landmass(world: World, { lat, lon }: Point): number | null {
  const key = `${lat},${lon}`, known = world.found.get(key);
  if (known !== undefined) return known;
  const kx = Math.max(0.01, Math.cos((lat * Math.PI) / 180)), dy = SHORE_KM / KM_PER_DEGREE, dx = dy / kx;
  let at: number | null = null, near = dy;
  for (let i = 0; i < world.land.length; i++) {
    const s = world.land[i], [x0, y0, x1, y1] = s.box;
    if (lon < x0 - dx || lon > x1 + dx || lat < y0 - dy || lat > y1 + dy) continue;
    if (inside(s, lon, lat)) { at = world.mass[i]; break; }
    for (let a = 0; a + 3 < s.pts.length; a += 2) {
      const ax = (s.pts[a] - lon) * kx, ay = s.pts[a + 1] - lat, ex = (s.pts[a + 2] - s.pts[a]) * kx, ey = s.pts[a + 3] - s.pts[a + 1], len = ex * ex + ey * ey;
      const t = len ? Math.max(0, Math.min(1, -(ax * ex + ay * ey) / len)) : 0, d = Math.hypot(ax + t * ex, ay + t * ey);
      if (d < near) { near = d; at = world.mass[i]; }
    }
  }
  world.found.set(key, at);
  return at;
}

/** Zwischen zwei Orten liegt Meer, das sich auf dem Landweg nicht umgehen lässt. */
export function overSea(world: World, a: Point, b: Point): boolean {
  const from = landmass(world, a), to = landmass(world, b);
  return from === null || from !== to;
}
