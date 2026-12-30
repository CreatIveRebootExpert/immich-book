/*
 * Baut public/geo/fein/<Zeile>-<Spalte>.bin für nahe Ausschnitte: je 0,01° eine Landschaftsklasse, Kacheln von 6° ab 90° Nord und
 * 180° West, zwei Felder je Byte, mit gzip gepackt; dazu index.json mit allen Kacheln. Erst scripts/landschaft.mjs laufen lassen.
 * Quellen: ESA WorldCover 2021 (CC BY 4.0, Quellenangabe in README.md; Ordner von scripts/worldcover.mjs) und NOAA ETOPO5 (gemeinfrei).
 * Aufruf: node scripts/landschaft-fein.mjs <Ordner> <ETOPO5.DAT>
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

const [dir, dat] = process.argv.slice(2);
if (!dir || !dat) throw new Error("Bitte den Ordner mit WorldCover und ETOPO5.DAT angeben.");
const W = 36_000, H = 15_000, SIZE = 1125, CELLS = 300, TILE = 600, GRASS = 1, DESERT = 3, MOUNTAIN = 4;

const raw = readFileSync(dat), EW = 4320, EH = 2160;
const node = (x, y) => Math.max(0, raw.readInt16BE((Math.min(EH - 1, Math.max(0, y)) * EW + ((x + EW) % EW)) * 2));
const heights = new Float32Array(EW * EH), relief = new Float32Array(EW * EH);
for (let y = 0; y < EH; y++) for (let x = 0; x < EW; x++) {
  let lo = Infinity, hi = 0;
  for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const h = node(x + u, y + v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  heights[y * EW + x] = node(x, y); relief[y * EW + x] = hi - lo;
}
/** Zwischen den vier Nachbarn gemittelt, damit keine Stufen entstehen */
function between(f, lon, lat) {
  const x = (((lon + 360) % 360) * 12), y = Math.min(EH - 1.001, Math.max(0, (90 - lat) * 12)), i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
  const a = (u, v) => f[(j + v) * EW + ((i + u) % EW)];
  return (a(0, 0) * (1 - s) + a(1, 0) * s) * (1 - t) + (a(0, 1) * (1 - s) + a(1, 1) * s) * t;
}
const coarse = gunzipSync(readFileSync(new URL("../public/geo/landschaft.bin", import.meta.url)));
const coarseAt = (lon, lat) => { const i = Math.floor((90 - lat) * 20) * 7200 + Math.floor((lon + 180) * 20); return (coarse[i >> 1] >> (i & 1 ? 4 : 0)) & 15; };

let grid = new Uint8Array(W * H);
const votes = new Uint16Array(101);
for (const file of readdirSync(dir).filter((f) => f.endsWith(".gz"))) {
  const [, ns, la, ew, lo] = file.match(/^([NS])(\d\d)([EW])(\d{3})/), top = (ns === "N" ? 1 : -1) * la + 3, left = (ew === "E" ? 1 : -1) * lo, px = gunzipSync(readFileSync(path.join(dir, file)));
  for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) {
    votes.fill(0);
    const f = SIZE / CELLS;
    for (let v = Math.floor(y * f); v < (y + 1) * f; v++) for (let u = Math.floor(x * f); u < (x + 1) * f; u++) votes[px[v * SIZE + u]]++;
    const lon = left + (x + 0.5) / 100, lat = top - (y + 0.5) / 100, low = votes[20] + votes[30], bare = votes[60] + votes[100];
    if (!(low + bare + votes[10] + votes[40] + votes[50] + votes[70] + votes[90] + votes[95])) continue;
    const high = low + bare > 0 ? between(heights, lon, lat) : 0, steep = low + bare > 0 ? between(relief, lon, lat) : 0;
    const above = high > Math.max(300, Math.min(3500, 3450 - 100 * (Math.abs(lat) - 30))) && steep > 400;
    const arid = low + bare > 0 && coarseAt(lon, lat) === DESERT, dry = arid && !above;
    const share = [0, votes[40] + votes[50] + votes[90], votes[10] + votes[95], 0, 0, votes[70]];
    share[above ? MOUNTAIN : dry ? DESERT : GRASS] += low;
    // Kahler Boden ist nur in trockenen Gegenden Wüste, sonst Fels.
    share[above || (steep > 350 && high > 700) || (Math.abs(lat) > 35 && !arid) ? MOUNTAIN : DESERT] += bare;
    let best = GRASS;
    for (let c = 1; c < 6; c++) if (share[c] > share[best]) best = c;
    grid[Math.round((90 - top) * 100 + y) * W + Math.round((left + 180) * 100 + x)] = best;
  }
}
// Etwas über Ufer und Küste hinaus, dort schneidet das Zeichnen genau.
for (let n = 0; n < 6; n++) {
  const old = grid.slice();
  for (let i = W; i < grid.length - W; i++) if (!old[i]) grid[i] = old[i - 1] || old[i + 1] || old[i - W] || old[i + W];
}
const out = new URL("../public/geo/fein/", import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const index = [];
let bytes = 0;
for (let r = 0; r < H / TILE; r++) for (let c = 0; c < W / TILE; c++) {
  const packed = Buffer.alloc((TILE * TILE) / 2);
  let any = false;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = grid[(r * TILE + y) * W + c * TILE + x], i = y * TILE + x; if (v) any = true; packed[i >> 1] |= v << (i & 1 ? 4 : 0); }
  if (!any) continue;
  const gz = gzipSync(packed, { level: 9 });
  writeFileSync(new URL(`${r}-${c}.bin`, out), gz);
  index.push(`${r}-${c}`);
  bytes += gz.length;
}
writeFileSync(new URL("index.json", out), JSON.stringify(index));
console.info({ kacheln: index.length, MB: Math.round(bytes / 1e5) / 10 });
