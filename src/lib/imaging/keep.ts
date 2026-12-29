import sharp from "sharp";

/** Schneidet ein Bild auf den Teil ohne gesperrte Person zu, bevor es an ein Modell geht. */
export async function onlyKept(data: Buffer, keep: { x: number; y: number; w: number; h: number } | null | undefined): Promise<Buffer> {
  if (!keep) return data;
  const { data: upright, info } = await sharp(data).autoOrient().toBuffer({ resolveWithObject: true });
  const left = Math.round(keep.x * info.width), top = Math.round(keep.y * info.height);
  return sharp(upright).extract({ left, top, width: Math.min(info.width - left, Math.round(keep.w * info.width)), height: Math.min(info.height - top, Math.round(keep.h * info.height)) }).toBuffer();
}
