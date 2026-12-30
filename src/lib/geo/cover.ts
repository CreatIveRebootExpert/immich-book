import type { Rect } from "../book/geometry";

/** Landschaft aus public/geo/landschaft.bin (scripts/landschaft.mjs). Wiese ist der Grund, die übrigen liegen als Flächen darauf. */
export const COVERS = { forest: 2, desert: 3, mountain: 4, ice: 5 } as const;
export type Cover = keyof typeof COVERS;
export type CoverGrid = { w: number; h: number; /** Zwei Felder je Byte, das erste unten */ cells: Uint8Array; fine?: FineCover };
/** Feine Kacheln für nahe Ausschnitte (public/geo/fein, scripts/landschaft-fein.mjs): `index` nennt alle, die es gibt, `tiles` hält die geladenen. */
export type FineCover = { index: Set<string>; tiles: Map<string, Uint8Array> };

const unzip = async (gz: Uint8Array<ArrayBuffer>) => new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());

/** Kacheln sind 6° groß und haben Felder von 0,01°. */
const TILE = 6, FIELDS = 600;
/** Bis zu dieser Ausdehnung der Orte in Grad lohnen feine Kacheln. */
const NEAR = 9;
/** Feiner als so viel Grad je Rasterfeld der Seite zeichnen die feinen Kacheln. */
const FINE = 0.05;

/** Kacheln rund um die Orte, großzügig für jedes Seitenformat; leer bei weiten Reisen */
export function fineTiles(points: { lat: number; lon: number }[]): string[] {
  if (!points.length) return [];
  const lons = points.map((p) => points[0].lon + ((((p.lon - points[0].lon + 180) % 360) + 360) % 360) - 180), lats = points.map((p) => p.lat);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const size = Math.max(x1 - x0, (y1 - y0) / Math.cos((Math.max(Math.abs(y0), Math.abs(y1), 1) * Math.PI) / 180), 0.15);
  if (!(size <= NEAR)) return [];
  const reach = size * 1.8, x = (x0 + x1) / 2, y = (y0 + y1) / 2, out = new Set<string>();
  for (let r = Math.max(0, Math.floor((90 - y - reach) / TILE)); r <= Math.min(180 / TILE - 1, Math.floor((90 - y + reach) / TILE)); r++)
    for (let c = Math.floor((x + 180 - reach) / TILE); c <= Math.floor((x + 180 + reach) / TILE); c++) out.add(`${r}-${((c % 60) + 60) % 60}`);
  return [...out];
}

/** Lädt die feinen Kacheln rund um die Orte dazu; `load` holt eine Datei aus public/geo/fein. */
export async function withFine<W extends { cover: CoverGrid | null }>(world: W, points: { lat: number; lon: number }[], load: (file: string) => Promise<Uint8Array<ArrayBuffer>>): Promise<W> {
  const wanted = fineTiles(points);
  if (!world.cover || !wanted.length) return world;
  const index = new Set(JSON.parse(new TextDecoder().decode(await load("index.json"))) as string[]);
  const tiles = new Map(await Promise.all(wanted.filter((t) => index.has(t)).map(async (t) => [t, await unzip(await load(`${t}.bin`))] as const)));
  return { ...world, cover: { ...world.cover, fine: { index, tiles } } };
}

export async function readCover(gz: Uint8Array<ArrayBuffer>): Promise<CoverGrid> {
  const cells = await unzip(gz);
  // Doppelt so breit wie hoch, zwei Felder je Byte: h² Bytes
  const h = Math.sqrt(cells.length);
  if (!Number.isInteger(h)) throw new Error("Die Landschaftsdaten sind beschädigt.");
  return { w: 2 * h, h, cells };
}

/** Punkt in Millimetern */
type XY = [x: number, y: number];
/** Rasterweite in Millimetern bei 21 cm Seitenbreite; Proben je Rasterfeld und Richtung */
const STEP = 1.5, PROBES = 3;
/** So weit in Grad verschwimmen die Stufen der Daten */
const SMOOTH = 0.16, SMOOTH_FINE = 0.016;

/** Umrisse je Landschaft im Rahmen `area`, relativ zu seiner Ecke. `back` rechnet Millimeter in Grad um. */
export function coverRings(grid: CoverGrid, area: Rect, k: number, back: (x: number, y: number) => { lon: number; lat: number }): Record<Cover, XY[][]> {
  const step = STEP * k, nx = Math.ceil(area.w / step) + 3, ny = Math.ceil(area.h / step) + 3;
  const at = (i: number) => (i - 1) * step;
  // Je Knoten der Anteil jeder Klasse in seiner Umgebung
  const share = new Float32Array(nx * ny * 6), hits = PROBES * PROBES;
  // Abstand von 180° West und vom Nordpol
  const west = Array.from({ length: nx * PROBES }, (_, i) => (((back(area.x + at((i + 0.5) / PROBES - 0.5), area.y).lon + 180) % 360) + 360) % 360);
  const north = Array.from({ length: ny * PROBES }, (_, i) => Math.min(179.999, Math.max(0, 90 - back(area.x, area.y + at((i + 0.5) / PROBES - 0.5)).lat)));
  const degrees = Math.abs(back(area.x + step, area.y).lon - back(area.x, area.y).lon);
  const pick = (cells: Uint8Array, i: number) => (cells[i >> 1] >> (i & 1 ? 4 : 0)) & 15;
  const tile = (x: number, y: number) => `${Math.floor(y / TILE)}-${Math.floor(x / TILE) % 60}`;
  const names = degrees < FINE && grid.fine ? new Set(north.flatMap((y, v) => (v % PROBES ? [] : west.filter((_, u) => u % PROBES === 0).map((x) => tile(x, y))))) : null;
  // Fehlt eine Kachel, gilt für die ganze Karte das grobe Raster, sonst sähe man die Naht.
  const fine = names && [...names].every((t) => grid.fine!.tiles.has(t) || !grid.fine!.index.has(t)) ? grid.fine!.tiles : null;
  const field = (deg: number) => Math.min(FIELDS - 1, Math.floor(((deg % TILE) / TILE) * FIELDS));
  north.forEach((y, v) => west.forEach((x, u) => {
    const cells = fine?.get(tile(x, y));
    const cls = (cells && pick(cells, field(y) * FIELDS + field(x))) || pick(grid.cells, Math.floor((y / 180) * grid.h) * grid.w + (Math.floor((x / 360) * grid.w) % grid.w));
    share[(Math.floor(v / PROBES) * nx + Math.floor(u / PROBES)) * 6 + cls] += 1 / hits;
  }));
  // In nahen Ausschnitten ist ein Feld der Daten größer als eins auf der Seite: mehr Runden, sonst sähe man Stufen.
  const rounds = Math.min(12, Math.max(1, Math.round(((fine ? SMOOTH_FINE : SMOOTH) / degrees) ** 2)));
  const rings = (cls: number): XY[][] => {
    let f = new Float32Array(nx * ny);
    for (let i = 0; i < f.length; i++) f[i] = share[i * 6 + cls];
    // Weichzeichnen mit den Nachbarn, am Rand mit sich selbst
    for (let n = 0; n < rounds; n++) {
      const old = f;
      f = new Float32Array(nx * ny);
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        let s = 0;
        for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) s += old[Math.min(ny - 1, Math.max(0, y + v)) * nx + Math.min(nx - 1, Math.max(0, x + u))] * (u && v ? 1 : u || v ? 2 : 4);
        f[y * nx + x] = s / 16;
      }
    }
    // Leerer Rand, damit sich jeder Umriss schließt; er liegt außerhalb des Rahmens.
    for (let x = 0; x < nx; x++) f[x] = f[(ny - 1) * nx + x] = 0;
    for (let y = 0; y < ny; y++) f[y * nx] = f[y * nx + nx - 1] = 0;
    return contours(f, nx, ny, 0.5).map((r) => r.map(([x, y]): XY => [at(x), at(y)]));
  };
  return { forest: rings(COVERS.forest), desert: rings(COVERS.desert), mountain: rings(COVERS.mountain), ice: rings(COVERS.ice) };
}

/** Höhenlinien bei `level` als geschlossene Ringe (Marching Squares). Außen muss das Feld darunter liegen. */
export function contours(f: Float32Array, nx: number, ny: number, level: number): XY[][] {
  // Kante 2i liegt rechts von Knoten i, Kante 2i + 1 darunter. Jede wird von höchstens zwei Strecken berührt.
  const next = new Map<number, number>();
  const link = (a: number, b: number) => next.set(a, b);
  for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const i = y * nx + x, a = f[i] >= level, b = f[i + 1] >= level, c = f[i + nx + 1] >= level, d = f[i + nx] >= level;
    const top = 2 * i, right = 2 * (i + 1) + 1, bottom = 2 * (i + nx), left = 2 * i + 1;
    // Gerichtet: Das Innere liegt immer auf derselben Seite, so schließen sich die Ringe von selbst.
    switch ((a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0)) {
      case 1: link(bottom, left); break;
      case 2: link(right, bottom); break;
      case 3: link(right, left); break;
      case 4: link(top, right); break;
      case 5: link(top, right); link(bottom, left); break;
      case 6: link(top, bottom); break;
      case 7: link(top, left); break;
      case 8: link(left, top); break;
      case 9: link(bottom, top); break;
      case 10: link(left, top); link(right, bottom); break;
      case 11: link(right, top); break;
      case 12: link(left, right); break;
      case 13: link(bottom, right); break;
      case 14: link(left, bottom); break;
    }
  }
  const point = (e: number): XY => {
    const i = e >> 1, j = e & 1 ? i + nx : i + 1, t = (level - f[i]) / (f[j] - f[i]), x = i % nx, y = Math.floor(i / nx);
    return e & 1 ? [x, y + t] : [x + t, y];
  };
  const out: XY[][] = [];
  while (next.size) {
    const start = next.keys().next().value!, ring: XY[] = [];
    for (let e: number | undefined = start; e !== undefined && next.has(e);) { ring.push(point(e)); const n: number = next.get(e)!; next.delete(e); e = n; }
    if (ring.length > 2) out.push(ring);
  }
  return out;
}
