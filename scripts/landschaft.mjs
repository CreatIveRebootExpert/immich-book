/*
 * Baut public/geo/landschaft.bin: je 0,05° eine Landschaftsklasse, zwei je Byte, mit gzip gepackt.
 * Quellen, beide gemeinfrei: Natural Earth I mit Landbedeckung (NE1_LR_LC.tif) und NOAA ETOPO5 (ETOPO5.DAT).
 * Aufruf: node scripts/landschaft.mjs <NE1_LR_LC.tif> <ETOPO5.DAT>
 * https://naciscdn.org/naturalearth/10m/raster/NE1_LR_LC.zip
 * https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DAT
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import sharp from "sharp";

const [tif, dat] = process.argv.slice(2);
if (!tif || !dat) throw new Error("Bitte NE1_LR_LC.tif und ETOPO5.DAT angeben.");
const W = 7200, H = 3600, GRASS = 1, FOREST = 2, DESERT = 3, MOUNTAIN = 4, ICE = 5;

/** Klasse aus der Farbe der Vorlage; 0 ist Wasser */
function classOf(r, g, b) {
  if (r > 252 && g > 252 && b > 252) return 0;
  if (g - r > 13) return FOREST;
  if (b - r >= 10) return ICE;
  if (b - r >= 3) return MOUNTAIN;
  if (r - g > 5 || (r > 239 && b > 208)) return DESERT;
  return GRASS;
}
const { data, info } = await sharp(tif, { limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const grid = new Uint8Array(W * H), votes = new Uint16Array(6);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  votes.fill(0);
  for (let v = Math.floor((y * info.height) / H); v < ((y + 1) * info.height) / H; v++) for (let u = Math.floor((x * info.width) / W); u < ((x + 1) * info.width) / W; u++) {
    const i = (v * info.width + u) * 3;
    votes[classOf(data[i], data[i + 1], data[i + 2])]++;
  }
  let best = 0;
  for (let c = 1; c < 6; c++) if (votes[c] && votes[c] >= (best ? votes[best] : 1)) best = c;
  grid[y * W + x] = best;
}

// An der Küste mischt die Vorlage Land und Wasser zu falschen Farben, dort zählt das Feld dahinter.
const first = grid.slice(), wet = (x, y) => y < 0 || y >= H || !first[y * W + ((x + W) % W)];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (y > H * (150 / 180) && grid[y * W + x]) { grid[y * W + x] = ICE; continue; }
  let edge = false;
  for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) edge ||= wet(x + u, y + v);
  if (edge) grid[y * W + x] = 0;
}
const spread = (rounds) => {
  for (let n = 0; n < rounds; n++) {
    const old = grid.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!old[y * W + x])
      for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const c = y + v < 0 || y + v >= H ? 0 : old[(y + v) * W + ((x + u + W) % W)]; if (c) { grid[y * W + x] = c; break; } }
  }
};
spread(3);
// Kleine Inseln haben kein Feld dahinter: Wald, wo die Vorlage ihn zeigt, sonst Wiese.
for (let i = 0; i < grid.length; i++) if (!grid[i] && first[i]) grid[i] = first[i] === FOREST ? FOREST : GRASS;

// Den hellen Fleck, den die Vorlage um kleine Inseln am Äquator malt, hält `classOf` für Wüste.
const seen = new Uint8Array(W * H);
for (let y = H * (78 / 180); y < H * (102 / 180); y++) for (let x = 0; x < W; x++) {
  if (!first[y * W + x] || seen[y * W + x]) continue;
  const island = [y * W + x];
  seen[island[0]] = 1;
  for (const i of island) for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const j = (Math.floor(i / W) + v) * W + ((i % W) + u + W) % W;
    if (first[j] && !seen[j]) { seen[j] = 1; island.push(j); }
  }
  if (island.length < 600) for (const i of island) if (grid[i] === DESERT) grid[i] = GRASS;
}

// Gebirge: große Höhenunterschiede zu den Nachbarn, je Feld 5 Bogenminuten
const raw = readFileSync(dat), EW = 4320, EH = 2160;
const height = (x, y) => Math.max(0, raw.readInt16BE((Math.min(EH - 1, Math.max(0, y)) * EW + ((x + EW) % EW)) * 2));
const rough = new Uint8Array(EW * EH);
for (let y = 0; y < EH; y++) for (let x = 0; x < EW; x++) {
  let lo = Infinity, hi = 0;
  for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const h = height(x + u, y + v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  if ((hi - lo > 750 && hi > 1100) || (hi - lo > 350 && height(x, y) > 1900)) rough[y * EW + x] = 1;
}
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x;
  if (grid[i] && grid[i] !== ICE && rough[Math.floor((y * EH) / H) * EW + ((Math.floor((x * EW) / W) + EW / 2) % EW)]) grid[i] = MOUNTAIN;
}

// Die Landschaft reicht etwas ins Meer; die genaue Küste schneidet erst das Zeichnen.
spread(8);
const packed = Buffer.alloc((W * H) / 2);
for (let i = 0; i < W * H; i++) packed[i >> 1] |= grid[i] << (i & 1 ? 4 : 0);
const out = gzipSync(packed, { level: 9 });
writeFileSync(new URL("../public/geo/landschaft.bin", import.meta.url), out);
const count = [0, 0, 0, 0, 0, 0];
for (const c of grid) count[c]++;
console.info({ kB: Math.round(out.length / 1000), anteile: count.map((c) => Math.round((c / grid.length) * 1000) / 10) });
const RGB = [[156, 195, 216], [207, 220, 174], [143, 174, 131], [236, 217, 162], [184, 179, 170], [250, 252, 255]];
if (process.env.BILD) await sharp(Buffer.from(Uint8Array.from({ length: W * H * 3 }, (_, i) => RGB[grid[Math.floor(i / 3)]][i % 3])), { raw: { width: W, height: H, channels: 3 } }).resize(1800).png().toFile(process.env.BILD);
