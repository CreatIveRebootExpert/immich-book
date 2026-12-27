/**
 * HDR-Fotos (PQ oder HLG) nach sRGB. Kameras legen sie als HEIF ab; Immich übernimmt die HDR-Werte unverändert
 * in seine Vorschau und kennzeichnet sie als sRGB, dadurch wirken sie grau und flau.
 */
export type Hdr = { transfer: "pq" | "hlg"; primaries: number; /** hellster Bildpunkt in cd/m² */ peak: number };

/** So viele Bytes vom Dateianfang genügen für die Farbangaben. */
export const HEAD_BYTES = 65_536;

type Box = { type: string; start: number; end: number };
function boxes(b: Buffer, start: number, end: number): Box[] {
  const out: Box[] = [];
  for (let p = start; p + 8 <= end && p + 8 <= b.length; ) {
    let size = b.readUInt32BE(p), head = 8;
    if (size === 1 && p + 16 <= b.length) { size = Number(b.readBigUInt64BE(p + 8)); head = 16; }
    if (size === 0) size = end - p;
    if (size < head) break;
    out.push({ type: b.toString("latin1", p + 4, p + 8), start: p + head, end: Math.min(p + size, end) });
    p += size;
  }
  return out;
}

export const isHeif = (b: Buffer) => b.length > 12 && b.toString("latin1", 4, 8) === "ftyp";

/** Liest die Farbangaben des Hauptbilds. Andere Bilder der Datei (etwa Helligkeitskarten von iPhones) zählen nicht. */
export function readHdr(b: Buffer): Hdr | null {
  if (!isHeif(b)) return null;
  try {
    const find = (list: Box[], type: string) => list.find((x) => x.type === type);
    const meta = find(boxes(b, 0, b.length), "meta");
    if (!meta) return null;
    const inner = boxes(b, meta.start + 4, meta.end);
    const pitm = find(inner, "pitm"), iprp = find(inner, "iprp");
    if (!pitm || !iprp) return null;
    const primary = b[pitm.start] ? b.readUInt32BE(pitm.start + 4) : b.readUInt16BE(pitm.start + 4);
    const parts = boxes(b, iprp.start, iprp.end);
    const ipco = find(parts, "ipco");
    if (!ipco) return null;
    const props = boxes(b, ipco.start, ipco.end);
    const mine: Box[] = [];
    for (const { start } of parts.filter((x) => x.type === "ipma")) {
      const wideId = b[start] > 0, wideIndex = (b[start + 3] & 1) === 1;
      let p = start + 8;
      for (let n = b.readUInt32BE(start + 4); n > 0; n--) {
        const id = wideId ? b.readUInt32BE(p) : b.readUInt16BE(p);
        p += wideId ? 4 : 2;
        for (let k = b[p++]; k > 0; k--) {
          const index = wideIndex ? b.readUInt16BE(p) & 0x7fff : b[p] & 0x7f;
          p += wideIndex ? 2 : 1;
          if (id === primary && props[index - 1]) mine.push(props[index - 1]);
        }
      }
    }
    const colr = mine.find((x) => x.type === "colr" && b.toString("latin1", x.start, x.start + 4) === "nclx");
    if (!colr) return null;
    const code = b.readUInt16BE(colr.start + 6);
    const transfer = code === 16 ? "pq" : code === 18 ? "hlg" : null;
    if (!transfer) return null;
    const clli = find(mine, "clli");
    const stated = transfer === "pq" && clli ? b.readUInt16BE(clli.start) : 0;
    return { transfer, primaries: b.readUInt16BE(colr.start + 4), peak: stated ? Math.min(10_000, Math.max(WHITE, stated)) : 1000 };
  } catch (e) {
    if (e instanceof RangeError) return null; // beschädigt oder abgeschnitten
    throw e;
  }
}

/** Helligkeit von weißem Papier in HDR-Aufnahmen (ITU-R BT.2408) */
const WHITE = 203;
const M1 = 2610 / 16384, M2 = (2523 / 4096) * 128, C1 = 3424 / 4096, C2 = (2413 / 4096) * 32, C3 = (2392 / 4096) * 32;
const fromPq = (v: number) => { const p = v ** (1 / M2); return 10_000 * (Math.max(0, p - C1) / (C2 - C3 * p)) ** (1 / M1); };
const toPq = (nits: number) => { const p = (nits / 10_000) ** M1; return ((C1 + C2 * p) / (1 + C3 * p)) ** M2; };
const fromHlg = (v: number) => (v <= 0.5 ? (v * v) / 3 : (Math.exp((v - 0.55991073) / 0.17883277) + 0.28466892) / 12);

/** Lichter weich auf Papierweiß stauchen (Kurve nach ITU-R BT.2390), Schatten und Mitten bleiben. */
function compress(nits: number, peak: number): number {
  if (peak <= WHITE) return Math.min(nits, WHITE);
  const top = toPq(peak), limit = toPq(WHITE) / top, knee = 1.5 * limit - 0.5;
  const v = Math.min(1, toPq(nits) / top);
  if (v <= knee) return nits;
  const t = (v - knee) / (1 - knee), t2 = t * t, t3 = t2 * t;
  return fromPq(((2 * t3 - 3 * t2 + 1) * knee + (t3 - 2 * t2 + t) * (1 - knee) + (3 * t2 - 2 * t3) * limit) * top);
}

/** Linear nach sRGB-Primärfarben, zeilenweise */
const TO_SRGB: Record<number, number[]> = {
  9: [1.660491, -0.587641, -0.07285, -0.12455, 1.1329, -0.008349, -0.018151, -0.100579, 1.11873],
  12: [1.224940, -0.224940, 0, -0.042057, 1.042057, 0, -0.019638, -0.078636, 1.098274],
};
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const GAINS = 8192, SHADES = 16_384;

/** Rechnet RGB-Werte mit `bits` Bit je Kanal in 8-Bit-sRGB um. */
export function hdrToSrgb(src: Uint8Array | Uint16Array, width: number, height: number, stride: number, bits: number, hdr: Hdr): Uint8Array<ArrayBuffer> {
  const top = 2 ** bits - 1, hlg = hdr.transfer === "hlg";
  const light = Float64Array.from({ length: top + 1 }, (_, i) => (hlg ? fromHlg(i / top) : fromPq(i / top)));
  // Verhältnis Ziel zu Quelle je Helligkeit, über die Wurzel verteilt, damit Schatten fein genug abgestuft sind
  const gain = Float64Array.from({ length: GAINS + 1 }, (_, i) => { const n = (i / GAINS) ** 2 * 10_000; return (n ? compress(n, hdr.peak) / n : 1) / WHITE; });
  const shade = Uint8Array.from({ length: SHADES + 1 }, (_, i) => { const l = i / SHADES; return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)); });
  const [a, b, c, d, e, f, g, h, k] = TO_SRGB[hdr.primaries] ?? IDENTITY;
  const out = new Uint8Array(width * height * 3);
  for (let y = 0, q = 0; y < height; y++) {
    for (let x = 0, p = y * stride; x < width; x++, p += 3, q += 3) {
      let r = light[src[p]], v = light[src[p + 1]], w = light[src[p + 2]];
      if (hlg) { const s = 1000 * (0.2627 * r + 0.678 * v + 0.0593 * w) ** 0.2; r *= s; v *= s; w *= s; }
      const s = gain[(Math.sqrt(Math.min(1, Math.max(r, v, w) / 10_000)) * GAINS + 0.5) | 0];
      r *= s; v *= s; w *= s;
      let R = a * r + b * v + c * w, G = d * r + e * v + f * w, B = g * r + h * v + k * w;
      // Farben außerhalb von sRGB zum Grau gleicher Helligkeit ziehen statt Kanäle abzuschneiden
      const lo = Math.min(R, G, B), hi = Math.max(R, G, B);
      if (lo < 0 || hi > 1) {
        const l = Math.min(1, 0.2126 * R + 0.7152 * G + 0.0722 * B);
        const m = Math.min(lo < 0 ? l / (l - lo) : 1, hi > 1 ? (1 - l) / (hi - l) : 1);
        R = l + (R - l) * m; G = l + (G - l) * m; B = l + (B - l) * m;
      }
      out[q] = shade[(R * SHADES + 0.5) | 0];
      out[q + 1] = shade[(G * SHADES + 0.5) | 0];
      out[q + 2] = shade[(B * SHADES + 0.5) | 0];
    }
  }
  return out;
}
