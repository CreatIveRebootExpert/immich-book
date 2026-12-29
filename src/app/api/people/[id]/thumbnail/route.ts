import { z } from "zod";
import { route } from "@/lib/api";
import { immichFor } from "@/lib/immich/for-user";

export const GET = route<{ id: string }>(async (_req, user, { id }) => {
  const res = await immichFor(user).personThumbnail(z.uuid("Ungültige Personen-ID.").parse(id));
  return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") ?? "image/jpeg", "cache-control": "private, max-age=86400" } });
});
