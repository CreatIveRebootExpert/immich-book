import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { avoidBlocked } from "@/lib/book/blocked";
import { albumAssets } from "@/lib/immich/assets";
import { blockedPeople, ownProject } from "@/lib/projects";

/** Fotos mit Gesichtsrahmen, für Zuschnitt, Layout und Druckprüfung */
export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const project = await ownProject(user, id);
  if (!project.albumId) throw new HttpError(400, "Dem Buch ist kein Album zugeordnet.");
  const { ids } = z.object({ ids: z.array(z.uuid()).max(5000).optional() }).parse(await req.json());
  return Response.json({ assets: avoidBlocked(await albumAssets(user, project.albumId, ids), blockedPeople(project)) });
});
