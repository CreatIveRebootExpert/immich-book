import "server-only";
import type { User } from "@prisma/client";
import type { Effects } from "../book/types";
import { immichFor } from "../immich/for-user";
import { cached } from "./cache";
import { renderImage } from "./pipeline";

const SIZES = { thumb: 360, medium: 900, large: 1800 } as const;
export type PreviewSize = keyof typeof SIZES;

/** Bildschirmfassung eines Fotos als JPEG ohne EXIF, zwischengespeichert je Nutzer */
export function previewImage(user: User, assetId: string, size: PreviewSize, effects: Partial<Effects> = {}): Promise<Buffer> {
  const immich = immichFor(user);
  return cached(user.id, `v1|${assetId}|${size}|${JSON.stringify(effects)}`, async () => {
    const source = await cached(user.id, `v1|preview|${assetId}`, () => immich.view(assetId, "preview"));
    return (await renderImage(source, { effects, maxEdge: SIZES[size] })).data;
  });
}
