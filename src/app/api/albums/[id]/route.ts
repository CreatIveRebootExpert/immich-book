import { z } from "zod";
import { route } from "@/lib/api";
import { immichFor } from "@/lib/immich/for-user";

export const GET = route<{ id: string }>(async (_req, user, { id }) =>
  Response.json(await immichFor(user).albumPhotos(z.uuid("Ungültige Album-ID.").parse(id))),
);
