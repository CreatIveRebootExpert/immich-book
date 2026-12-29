import { z } from "zod";
import { route } from "@/lib/api";
import { albumAssets } from "@/lib/immich/assets";
import { immichFor } from "@/lib/immich/for-user";
import { knownLooks, measure } from "@/lib/selection";

const input = z.object({ ids: z.array(z.uuid()).max(5000), cachedOnly: z.boolean().default(false) })
  .refine((i) => i.cachedOnly || i.ids.length <= 40, { message: "Höchstens 40 Fotos je Messung." });

/** Messwerte für die Serienerkennung. Der Browser fragt in kleinen Paketen und zeigt so den Fortschritt. */
export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const album = z.uuid("Ungültige Album-ID.").parse(id);
  const { ids, cachedOnly } = input.parse(await req.json());
  // Nur Fotos dieses Albums, so bleibt fremdes Material unerreichbar.
  if (cachedOnly) {
    const inside = new Set((await immichFor(user).albumPhotos(album)).photos.map((p) => p.id));
    return Response.json({ looks: await knownLooks(user, ids.filter((i) => inside.has(i))) });
  }
  const assets = await albumAssets(user, album, ids);
  return Response.json({ looks: Object.fromEntries((await measure(user, assets)).flatMap((a) => (a.look ? [[a.id, a.look]] : []))) });
});
