import "server-only";
import sharp from "sharp";
import type { Rect } from "../book/geometry";
import type { Effects } from "../book/types";

sharp.concurrency(2);

export type RenderOptions = {
  effects: Partial<Effects>;
  /** längste Kante des ganzen Bildes in Pixeln, es wird nie vergrößert */
  maxEdge?: number;
  /** nach den Effekten auszuschneidender Bereich als Anteile */
  region?: Rect;
  quality?: number;
};

type Raw = { data: Buffer; width: number; height: number };
const fromRaw = (r: Raw) => sharp(r.data, { raw: { width: r.width, height: r.height, channels: 3 } });
const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

const MIN_DETAIL_EDGE = 1800;

/** Libvips akzeptiert Unschärfe erst ab 0,3 Pixeln. */
const usable = (sigma: number) => sigma >= 0.3;
/** Fließkomma, denn die ganzzahlige Voreinstellung verfälscht die Helligkeit um bis zu 4 Stufen. */
const gauss = (sigma: number) => ({ sigma, precision: "float" as const, minAmplitude: 0.02 });

/** Starke Unschärfe rechnet auf verkleinertem Bild: gleiches Ergebnis, aber nahezu unabhängig vom Radius. */
async function blurred(img: Raw, sigma: number): Promise<Buffer> {
  const k = Math.max(1, Math.floor(sigma / 5));
  if (k === 1) return fromRaw(img).blur(gauss(sigma)).raw().toBuffer();
  const width = Math.max(1, Math.round(img.width / k)), height = Math.max(1, Math.round(img.height / k));
  const small = await fromRaw(img).resize(width, height, { fit: "fill" }).raw().toBuffer();
  const soft = await fromRaw({ data: small, width, height }).blur(gauss(sigma / k)).raw().toBuffer();
  return fromRaw({ data: soft, width, height }).resize(img.width, img.height, { fit: "fill", kernel: "cubic" }).raw().toBuffer();
}

/** Konturen als Differenz zweier Weichzeichnungen, relativ zur Bildgröße und damit auflösungsunabhängig */
async function applyOutline(img: Raw, amount: number, only: boolean): Promise<Raw> {
  const edge = Math.max(img.width, img.height);
  const s = Math.max(0.3, edge * 0.0014);
  const soft = (sigma: number) => fromRaw(img).greyscale().blur(gauss(sigma)).toColourspace("b-w").raw({ depth: "float" }).toBuffer().then((b) => new Float32Array(b.buffer, b.byteOffset, b.length / 4));
  const [fine, coarse] = await Promise.all([soft(s), soft(s * 2.2)]);
  const out = Buffer.allocUnsafe(img.data.length);
  const gain = 16;
  for (let i = 0, p = 0; i < fine.length; i++, p += 3) {
    const line = clamp8(255 - Math.max(0, coarse[i] - fine[i] - 1.5) * gain) / 255;
    for (let c = 0; c < 3; c++) {
      const target = only ? 255 * line : img.data[p + c] * line;
      out[p + c] = clamp8(img.data[p + c] + (target - img.data[p + c]) * amount);
    }
  }
  return { ...img, data: out };
}

/** Farbkorrekturen in einem Durchgang auf 8-Bit-sRGB */
function applyColor(img: Raw, e: Partial<Effects>): Raw {
  const { brightness = 0, contrast = 0, saturation = 0, grayscale = 0, sepia = 0 } = e;
  if (!brightness && !contrast && !saturation && !grayscale && !sepia) return img;
  const k = contrast >= 0 ? 1 + contrast * 1.5 : 1 + contrast * 0.8;
  const shift = brightness * 90;
  const sat = (1 + saturation) * (1 - grayscale);
  const d = img.data;
  const out = Buffer.allocUnsafe(d.length);
  for (let p = 0; p < d.length; p += 3) {
    let r = (d[p] - 128) * k + 128 + shift;
    let g = (d[p + 1] - 128) * k + 128 + shift;
    let b = (d[p + 2] - 128) * k + 128 + shift;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = y + (r - y) * sat;
    g = y + (g - y) * sat;
    b = y + (b - y) * sat;
    if (sepia) {
      r += (y * 1.07 + 12 - r) * sepia;
      g += (y * 0.93 + 6 - g) * sepia;
      b += (y * 0.74 - b) * sepia;
    }
    out[p] = clamp8(r);
    out[p + 1] = clamp8(g);
    out[p + 2] = clamp8(b);
  }
  return { ...img, data: out };
}

/** Einheitlicher Weg für Vorschau und Druck: ausrichten, nach sRGB, verkleinern, Effekte, zuschneiden. */
export async function renderImage(input: Buffer, o: RenderOptions): Promise<{ data: Buffer; width: number; height: number }> {
  const e = o.effects;
  let base = sharp(input, { limitInputPixels: 300_000_000, failOn: "error" }).autoOrient().flatten({ background: "#ffffff" });
  // Feine Strukturen brauchen genug Pixel. Kleine Vorschauen entstehen daher groß und werden erst am Ende verkleinert.
  const work = o.maxEdge && (e.outline || e.sharpen) ? Math.max(o.maxEdge, MIN_DETAIL_EDGE) : o.maxEdge;
  if (work) base = base.resize({ width: work, height: work, fit: "inside", withoutEnlargement: true });
  const first = await base.toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let img: Raw = { data: first.data, width: first.info.width, height: first.info.height };
  if (first.info.channels === 1) img.data = await sharp(first.data, { raw: { width: img.width, height: img.height, channels: 1 } }).toColourspace("srgb").raw().toBuffer();

  const edge = Math.max(img.width, img.height);
  const blur = (e.blur ?? 0) * 0.03 * edge;
  if (usable(blur)) img = { ...img, data: await blurred(img, blur) };
  const radius = edge * 0.0006;
  if (e.sharpen) {
    const soft = await fromRaw(img).blur(gauss(Math.max(0.5, radius))).raw().toBuffer();
    const out = Buffer.allocUnsafe(img.data.length);
    for (let i = 0; i < out.length; i++) out[i] = clamp8(img.data[i] + (img.data[i] - soft[i]) * e.sharpen * 2.5);
    img = { ...img, data: out };
  }
  img = applyColor(img, e);
  if (e.outline) img = await applyOutline(img, e.outline, !!e.outlineOnly);

  if (o.maxEdge && Math.max(img.width, img.height) > o.maxEdge) {
    const small = await fromRaw(img).resize({ width: o.maxEdge, height: o.maxEdge, fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
    img = { data: small.data, width: small.info.width, height: small.info.height };
  }
  let final = fromRaw(img);
  if (o.region) {
    const { left, top, width, height } = pixelRegion(o.region, img.width, img.height);
    final = final.extract({ left, top, width, height });
  }
  const out = await final.withIccProfile("srgb").jpeg({ quality: o.quality ?? 82, chromaSubsampling: (o.quality ?? 82) >= 90 ? "4:4:4" : "4:2:0" }).toBuffer({ resolveWithObject: true });
  return { data: out.data, width: out.info.width, height: out.info.height };
}

/** Auf ganze Pixel nach außen gerundeter Ausschnitt, damit am Rahmenrand keine Lücke bleibt */
export function pixelRegion(r: Rect, width: number, height: number) {
  const left = Math.max(0, Math.floor(r.x * width));
  const top = Math.max(0, Math.floor(r.y * height));
  return { left, top, width: Math.max(1, Math.min(width, Math.ceil((r.x + r.w) * width)) - left), height: Math.max(1, Math.min(height, Math.ceil((r.y + r.h) * height)) - top) };
}
