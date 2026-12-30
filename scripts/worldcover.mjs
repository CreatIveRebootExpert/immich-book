/*
 * Lädt von ESA WorldCover 2021 (CC BY 4.0) je Kachel von 3° nur die verkleinerte Stufe mit 1125 × 1125 Bildpunkten
 * und legt sie entpackt und mit gzip gepackt ab. Vorhandene Kacheln bleiben, ein Abbruch schadet also nicht.
 * Aufruf: node scripts/worldcover.mjs <Ordner>
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync, inflateSync } from "node:zlib";

const dir = process.argv[2];
if (!dir) throw new Error("Bitte einen Ordner angeben.");
mkdirSync(dir, { recursive: true });
const HOST = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/", SIZE = 1125;

async function get(url, range) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(url, { headers: range ? { Range: `bytes=${range[0]}-${range[1]}` } : {}, signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (n > 4) throw e; await new Promise((f) => setTimeout(f, 1000 * 2 ** n)); }
  }
}
const names = [];
for (let next = ""; next !== null;) {
  const xml = (await get(`${HOST}?list-type=2&prefix=v200/2021/map/${next && `&continuation-token=${encodeURIComponent(next)}`}`)).toString();
  names.push(...[...xml.matchAll(/_([NS]\d\d[EW]\d{3})_Map\.tif</g)].map((m) => m[1]));
  next = xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? null;
}

async function load(name) {
  const file = path.join(dir, `${name}.gz`);
  if (existsSync(file)) return;
  const url = `${HOST}v200/2021/map/ESA_WorldCover_10m_2021_v200_${name}_Map.tif`, head = await get(url, [0, 65_535]);
  const tags = (at) => new Map(Array.from({ length: head.readUInt16LE(at) }, (_, i) => {
    const p = at + 2 + i * 12, wide = head.readUInt16LE(p + 2) === 4, count = head.readUInt32LE(p + 4), from = count * (wide ? 4 : 2) > 4 ? head.readUInt32LE(p + 8) : p + 8;
    return [head.readUInt16LE(p), () => Array.from({ length: count }, (_, j) => (wide ? head.readUInt32LE(from + j * 4) : head.readUInt16LE(from + j * 2)))];
  }));
  for (let at = head.readUInt32LE(4); at; at = head.readUInt32LE(at + 2 + head.readUInt16LE(at) * 12)) {
    const t = tags(at);
    if (t.get(256)()[0] !== SIZE) continue;
    if (t.get(259)()[0] !== 8 || (t.get(317)?.()[0] ?? 1) !== 1) throw new Error(`Unerwartetes Format: ${name}`);
    const tile = t.get(322)()[0], bytes = t.get(325)(), across = Math.ceil(SIZE / tile), out = Buffer.alloc(SIZE * SIZE);
    await Promise.all(t.get(324)().map(async (from, i) => {
      if (!bytes[i]) return;
      const px = inflateSync(await get(url, [from, from + bytes[i] - 1])), x0 = (i % across) * tile, y0 = Math.floor(i / across) * tile;
      for (let y = y0; y < Math.min(SIZE, y0 + tile); y++) px.copy(out, y * SIZE + x0, (y - y0) * tile, (y - y0) * tile + Math.min(tile, SIZE - x0));
    }));
    writeFileSync(`${file}.neu`, gzipSync(out));
    renameSync(`${file}.neu`, file);
    return;
  }
  throw new Error(`Stufe fehlt: ${name}`);
}
// Die Kacheln aus der Umgebungsvariable NUR zuerst, das hilft beim Ausprobieren.
const list = process.env.NUR ? process.env.NUR.split(",") : [...names];
let done = 0;
await Promise.all(Array.from({ length: 24 }, async () => { while (list.length) { await load(list.shift()); if (++done % 250 === 0) console.info(done); } }));
console.info(`${done} von ${names.length} Kacheln`);
