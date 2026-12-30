/*
 * Baut public/geo/welt.json aus Natural Earth 1:10 Mio. (gemeinfrei, naturalearthdata.com).
 * Aufruf: node scripts/weltkarte.mjs <Ordner mit ne_10m_*.geojson>, Quelle:
 * https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("Bitte den Ordner mit den GeoJSON-Dateien angeben.");
const load = (name) => JSON.parse(readFileSync(path.join(dir, `ne_10m_${name}.geojson`), "utf8")).features.filter((f) => f.geometry);
const polygons = (f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates);
const lines = (f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates);

/** Douglas-Peucker ohne Rekursion */
function simplify(pts, tolerance) {
  const keep = new Uint8Array(pts.length), stack = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), [ax, ay] = pts[a], dx = pts[b][0] - ax, dy = pts[b][1] - ay, len = dx * dx + dy * dy;
    let far = tolerance * tolerance, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = len ? Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / len)) : 0;
      const d = (pts[i][0] - ax - t * dx) ** 2 + (pts[i][1] - ay - t * dy) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** Tausendstel Grad, jeder Punkt als Abstand zum vorigen */
function pack(pts) {
  const out = [];
  let x = 0, y = 0;
  for (const p of pts) {
    const nx = Math.round(p[0] * 1000), ny = Math.round(p[1] * 1000);
    if (out.length && nx === x && ny === y) continue;
    out.push(nx - x, ny - y);
    x = nx; y = ny;
  }
  return out;
}
/** Hängt Linien aneinander, deren Enden sich eindeutig treffen. */
function join(list) {
  const key = (p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`, ends = new Map();
  for (const l of list) for (const p of [l[0], l.at(-1)]) ends.set(key(p), [...(ends.get(key(p)) ?? []), l]);
  const used = new Set(), out = [];
  for (const first of list) {
    if (used.has(first)) continue;
    used.add(first);
    let line = first;
    for (let side = 0; side < 2; side++) {
      for (;;) {
        const at = key(line.at(-1)), both = ends.get(at), next = both.length === 2 && both.find((l) => !used.has(l));
        if (!next) break;
        used.add(next);
        line = [...line, ...(key(next[0]) === at ? next : [...next].reverse()).slice(1)];
      }
      line = [...line].reverse();
    }
    out.push(line);
  }
  return out;
}
const packed = (list, tolerance, min) => list.map((r) => pack(simplify(r, tolerance))).filter((r) => r.length >= min * 2);

const parts = [...load("land"), ...load("minor_islands")].flatMap(polygons);
const outer = parts.map((p) => p[0]);
const land = packed(outer, 0.002, 4);
const holes = packed(parts.flatMap((p) => p.slice(1)), 0.002, 4);
const lakes = packed(load("lakes").filter((f) => f.properties.scalerank <= 6).flatMap(polygons).map((p) => p[0]), 0.004, 4);
const rivers = packed(join(load("rivers_lake_centerlines").filter((f) => f.properties.scalerank <= 6).flatMap(lines)), 0.006, 2);
const borders = packed(join(load("admin_0_boundary_lines_land").flatMap(lines)), 0.003, 2);

// Feste Verbindungen: Über Brücken, Dämme und Tunnel kommt man auch ohne Schiff und Flugzeug.
const LINKS = {
  "Eurotunnel": [[51.2, 0.9], [50.6, 2.3]], "Fünen–Jütland": [[55.4, 10.4], [55.5, 9.3]], "Großer Belt": [[55.4, 10.4], [55.5, 11.8]], "Öresund": [[55.6, 12.3], [55.8, 13.4]],
  "Falster–Seeland": [[54.85, 12.0], [55.3, 11.9]], "Lolland–Falster": [[54.8, 11.3], [54.85, 12.0]], "Rügen": [[54.45, 13.4], [54.2, 13.1]], "Fehmarn": [[54.45, 11.15], [54.2, 10.9]], "Sylt": [[54.9, 8.33], [54.8, 8.9]], "Usedom": [[53.95, 14.05], [53.9, 13.6]],
  "Öland": [[56.7, 16.65], [56.7, 16.2]], "Vendsyssel": [[57.4, 10.1], [56.6, 9.6]], "Als": [[54.95, 9.9], [54.95, 9.4]],
  "Bosporus": [[41.15, 28.7], [40.9, 29.4]], "Euböa": [[38.6, 23.7], [38.4, 23.2]], "Lefkada": [[38.7, 20.65], [38.8, 21.0]], "Krk": [[45.08, 14.6], [45.25, 14.7]],
  "Seeland (NL)": [[51.5, 3.8], [51.5, 4.5]], "Schouwen": [[51.68, 3.85], [51.5, 4.5]], "Oléron": [[45.93, -1.3], [45.85, -0.9]], "Ré": [[46.2, -1.4], [46.2, -0.95]],
  "Venedig": [[45.437, 12.335], [45.5, 12.2]], "Skye": [[57.3, -6.2], [57.3, -5.4]], "Anglesey": [[53.3, -4.4], [53.1, -4.0]], "Djerba": [[33.8, 10.9], [33.5, 10.9]],
  "Suezkanal": [[30.6, 33.5], [30.6, 31.5]], "Panamakanal": [[9.2, -79.0], [8.6, -80.5]], "Bahrain": [[26.1, 50.52], [26.3, 49.9]], "Abu Dhabi": [[24.44, 54.41], [24.3, 54.65]],
  "Kanmon": [[33.0, 131.0], [34.3, 132.0]], "Seto": [[33.8, 133.5], [34.8, 133.8]], "Seikan": [[43.2, 142.5], [40.7, 141.0]], "Awaji": [[34.4, 134.83], [34.8, 134.9]],
  "Singapur": [[1.36, 103.82], [1.7, 103.6]], "Penang": [[5.38, 100.25], [5.4, 100.5]], "Phuket": [[7.95, 98.35], [8.5, 98.5]], "Lantau": [[22.25, 113.94], [22.4, 114.1]], "Hongkong": [[22.26, 114.19], [22.4, 114.1]],
  "Long Island": [[40.8, -73.2], [41.2, -73.8]], "Staten Island": [[40.58, -74.15], [40.6, -74.4]], "Manhattan": [[40.78, -73.97], [41.2, -73.8]], "Key West": [[24.56, -81.78], [25.8, -80.7]], "Key Largo": [[25.1, -80.43], [25.8, -80.7]], "Prinz-Edward-Insel": [[46.3, -63.2], [46.2, -64.3]], "Kap Breton": [[46.2, -60.8], [45.5, -62.5]], "Montreal": [[45.5, -73.65], [45.4, -73.3]],
  "Tromsø": [[69.66, 18.94], [69.4, 19.6]], "Kvaløya": [[69.7, 18.5], [69.66, 18.94]], "Hinnøya": [[68.5, 15.5], [68.5, 17.3]], "Austvågøy": [[68.3, 14.7], [68.5, 15.5]], "Vestvågøy": [[68.2, 13.8], [68.3, 14.7]], "Flakstadøy": [[68.08, 13.25], [68.2, 13.8]], "Moskenesøy": [[67.97, 13.05], [68.08, 13.25]], "Langøya": [[68.7, 14.9], [68.5, 15.5]],
};
/** Kleine Inseln treffen die gerundeten Angaben oben nicht immer genau. */
const near = ([lat, lon]) => {
  let best = 0.05, at = -1;
  outer.forEach((r, i) => { for (const p of r) { const d = Math.hypot((p[0] - lon) * Math.cos((lat * Math.PI) / 180), p[1] - lat); if (d < best) { best = d; at = i; } } });
  return at;
};
const hit = ([lat, lon]) => outer.map((r, i) => ({ i, n: r.length })).filter(({ i }) => {
  const r = outer[i];
  let inside = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) if (r[a][1] > lat !== r[b][1] > lat && lon < ((r[b][0] - r[a][0]) * (lat - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) inside = !inside;
  return inside;
}).sort((a, b) => a.n - b.n)[0]?.i ?? near([lat, lon]);
if (land.length !== outer.length) console.warn(`${outer.length - land.length} winzige Inseln entfallen, Verbindungen werden umgerechnet.`);
const kept = new Map(); { let k = 0; outer.forEach((r, i) => { if (pack(simplify(r, 0.002)).length >= 8) kept.set(i, k++); }); }
const links = [];
for (const [name, [a, b]] of Object.entries(LINKS)) {
  const x = hit(a), y = hit(b);
  if (x < 0 || y < 0) console.warn(`${name}: ${x < 0 ? a : b} liegt nicht auf Land`);
  else if (x === y) console.info(`${name}: in den Daten schon verbunden`);
  else links.push([kept.get(x), kept.get(y)]);
}
const text = JSON.stringify({ land, holes, lakes, rivers, borders, links });
writeFileSync(new URL("../public/geo/welt.json", import.meta.url), text);
console.info({ land: land.length, holes: holes.length, lakes: lakes.length, rivers: rivers.length, borders: borders.length, links: links.length, kB: Math.round(text.length / 1000) });
