import { z } from "zod";
import { route } from "@/lib/api";
import { albumAssets } from "@/lib/immich/assets";
import { immichFor } from "@/lib/immich/for-user";

/** `?faces=1` liefert die Fotos mit Gesichtsrahmen und Aufnahmeort, für die Vorschau im Buch-Assistenten. */
export const GET = route<{ id: string }>(async (req, user, { id }) => {
  const album = z.uuid("Ungültige Album-ID.").parse(id);
  if (new URL(req.url).searchParams.has("faces")) return Response.json({ photos: await albumAssets(user, album, undefined, true) });
  return Response.json(await immichFor(user).albumPhotos(album));
});
