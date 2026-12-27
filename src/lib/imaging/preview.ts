import "server-only";
import type { User } from "@prisma/client";
import type { Effects } from "../book/types";
import { cached } from "./cache";
import { renderImage } from "./pipeline";
import { screenSource } from "./source";

const SIZES = { thumb: 360, medium: 900, large: 1800 } as const;
export type PreviewSize = keyof typeof SIZES;

/** Bildschirmfassung eines Fotos als JPEG ohne EXIF, zwischengespeichert je Nutzer */
export function previewImage(user: User, assetId: string, size: PreviewSize, effects: Partial<Effects> = {}): Promise<Buffer> {
  return cached(user.id, `v4|${assetId}|${size}|${JSON.stringify(effects)}`, async () => {
    return (await renderImage(await screenSource(user, assetId), { effects, maxEdge: SIZES[size] })).data;
  });
}
