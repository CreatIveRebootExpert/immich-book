import { route } from "@/lib/api";
import { immichFor } from "@/lib/immich/for-user";

export const GET = route(async (_req, user) => {
  const immich = immichFor(user);
  const [albums, features] = await Promise.all([immich.albums(), immich.features()]);
  return Response.json({ albums, features });
});
