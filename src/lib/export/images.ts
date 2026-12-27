import "server-only";
import type { User } from "@prisma/client";
import sharp from "sharp";
import { bleedRect, cropRect, pictureRect, type Rect } from "../book/geometry";
import type { Asset, Book, Effects } from "../book/types";
import { pixelRegion, renderImage } from "../imaging/pipeline";
import { cached } from "../imaging/cache";
import { immichFor } from "../immich/for-user";
import { mapLimit } from "../immich/assets";

type Need = { asset: Asset; effects: Partial<Effects>; frame: { w: number; h: number }; visible: Rect };
/** Alle Bilder des Buchs mit sichtbarem Ausschnitt; Schlüssel wie im Renderer */
function needs(book: Book): Map<string, Need> {
  const out = new Map<string, Need>();
  for (const page of book.pages) {
    const bg = page.background;
    if (bg.type === "photo" && book.assets[bg.assetId]) {
      const frame = bleedRect(book.print);
      out.set(`bg-${page.id}`, { asset: book.assets[bg.assetId], effects: { blur: bg.blur }, frame, visible: cropRect(book.assets[bg.assetId], frame, { cx: 0.5, cy: 0.5, zoom: 1 }) });
    }
    for (const el of page.elements) {
      const asset = el.type === "photo" && el.assetId ? book.assets[el.assetId] : undefined;
      if (el.type !== "photo" || !asset) continue;
      const frame = pictureRect(el);
      out.set(el.id, { asset, effects: el.effects, frame, visible: cropRect(asset, frame, el.crop) });
    }
  }
  return out;
}

export type PrintImage = { data: Buffer; region: Rect };
/** Rendert jedes Bild in Zielauflösung; mehr Pixel als nötig würden das PDF nur aufblähen. */
export async function printImages(user: User, book: Book, onDone: (done: number, total: number) => void, signal: AbortSignal): Promise<Map<string, PrintImage>> {
  const immich = immichFor(user);
  const list = [...needs(book)];
  let done = 0;
  const pairs = await mapLimit(list, 3, async ([key, n]) => {
    signal.throwIfAborted();
    let source: Buffer;
    try {
      source = await cached(user.id, `v1|best|${n.asset.id}`, () => immich.best(n.asset.id));
    } catch (e) {
      throw new Error(`„${n.asset.name}“ konnte nicht geladen werden: ${(e as Error).message}`);
    }
    const meta = await sharp(source).metadata();
    const { width, height } = meta.autoOrient;
    const pxPerMm = Math.max((n.visible.w * width) / n.frame.w, (n.visible.h * height) / n.frame.h);
    const factor = Math.min(1, book.print.targetDpi / 25.4 / pxPerMm);
    const maxEdge = Math.ceil(Math.max(width, height) * factor);
    const img = await renderImage(source, { effects: n.effects, maxEdge, region: n.visible, quality: 94 });
    // Der Ausschnitt ist auf ganze Pixel gerundet; seine echte Lage hält die Position exakt.
    const k = Math.min(1, maxEdge / Math.max(width, height));
    const W = Math.round(width * k), H = Math.round(height * k);
    const r = pixelRegion(n.visible, W, H);
    onDone(++done, list.length);
    return [key, { data: img.data, region: { x: r.left / W, y: r.top / H, w: r.width / W, h: r.height / H } }] as const;
  });
  return new Map(pairs);
}
