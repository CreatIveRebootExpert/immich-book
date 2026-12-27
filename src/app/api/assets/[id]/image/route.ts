import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { effectsSchema } from "@/lib/book/schema";
import { cached } from "@/lib/imaging/cache";
import { renderImage } from "@/lib/imaging/pipeline";
import { immichFor } from "@/lib/immich/for-user";

const SIZES = { thumb: 360, medium: 900, large: 1800 } as const;
const params = z.object({ size: z.enum(["thumb", "medium", "large"]).default("medium"), fx: z.string().max(500).optional() });

export const GET = route<{ id: string }>(async (req, user, { id }) => {
  const assetId = z.uuid().parse(id);
  const { size, fx } = params.parse(Object.fromEntries(new URL(req.url).searchParams));
  let effects;
  try {
    effects = effectsSchema.partial().parse(fx ? JSON.parse(fx) : {});
  } catch {
    throw new HttpError(400, "Ungültige Effekte.");
  }
  const immich = immichFor(user);
  const data = await cached(user.id, `v1|${assetId}|${size}|${JSON.stringify(effects)}`, async () => {
    const source = await cached(user.id, `v1|preview|${assetId}`, () => immich.view(assetId, "preview"));
    return (await renderImage(source, { effects, maxEdge: SIZES[size] })).data;
  });
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" },
  });
});
