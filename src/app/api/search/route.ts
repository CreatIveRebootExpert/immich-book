import { z } from "zod";
import { route } from "@/lib/api";
import { immichFor } from "@/lib/immich/for-user";

const params = z.object({ album: z.uuid(), query: z.string().trim().min(1).max(200).optional(), similarTo: z.uuid().optional() })
  .refine((p) => p.query || p.similarTo, "Bitte einen Suchbegriff eingeben.");

export const GET = route(async (req, user) => {
  const p = params.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json({ photos: await immichFor(user).smartSearch(p.album, p) });
});
