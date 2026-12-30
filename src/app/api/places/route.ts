import { z } from "zod";
import { route } from "@/lib/api";
import { immichFor } from "@/lib/immich/for-user";

const params = z.object({ name: z.string().trim().min(2, "Bitte mindestens zwei Buchstaben eingeben.").max(100) });

/** Ortsvorschläge für die Sammelspots im Buch-Assistenten */
export const GET = route(async (req, user) => {
  const { name } = params.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json({ places: await immichFor(user).searchPlaces(name) });
});
