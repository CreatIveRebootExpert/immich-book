import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { effectsSchema } from "@/lib/book/schema";
import { previewImage } from "@/lib/imaging/preview";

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
  return new Response(new Uint8Array(await previewImage(user, assetId, size, effects)), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" },
  });
});
