import sharp from "sharp";
import { THUMB, type Look } from "../book/series";
import type { Face } from "../book/types";

const EDGE = 1024;

/** Streuung des Laplace-Filters: je schärfer die Kanten, desto größer. */
function sharpness(gray: Buffer, width: number, height: number, areas: { x: number; y: number; w: number; h: number }[]): number {
  let n = 0, sum = 0, squares = 0;
  for (const r of areas) {
    const x0 = Math.max(1, Math.floor(r.x * width)), x1 = Math.min(width - 1, Math.ceil((r.x + r.w) * width));
    const y0 = Math.max(1, Math.floor(r.y * height)), y1 = Math.min(height - 1, Math.ceil((r.y + r.h) * height));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * width + x;
        const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
        n++; sum += v; squares += v * v;
      }
  }
  return n ? Math.round((squares / n - (sum / n) ** 2) * 100) / 100 : 0;
}

/** Graubild, Farbverteilung und Schärfe eines Fotos */
export async function lookAt(data: Buffer, faces: Face[] = []): Promise<Look> {
  const upright = await sharp(data).autoOrient().resize({ width: EDGE, height: EDGE, fit: "inside", withoutEnlargement: true }).removeAlpha().toColorspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const from = () => sharp(upright.data, { raw: upright.info });
  const gray = await from().greyscale().toColorspace("b-w").raw().toBuffer();
  const small = await from().resize(THUMB, THUMB, { fit: "fill" }).raw().toBuffer();
  const thumb = Buffer.alloc(THUMB * THUMB), counts = new Array<number>(64).fill(0);
  for (let i = 0; i < thumb.length; i++) {
    const [r, g, b] = [small[3 * i], small[3 * i + 1], small[3 * i + 2]];
    thumb[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    counts[(r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)]++;
  }
  const { width, height } = upright.info;
  return {
    gray: thumb.toString("base64"), colors: Buffer.from(counts.map((n) => Math.round((n * 255) / thumb.length))).toString("base64"),
    sharp: sharpness(gray, width, height, [{ x: 0, y: 0, w: 1, h: 1 }]),
    face: faces.length ? sharpness(gray, width, height, faces) : null,
  };
}
