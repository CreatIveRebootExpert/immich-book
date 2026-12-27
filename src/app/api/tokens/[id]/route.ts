import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";

export const DELETE = route<{ id: string }>(async (_req, user, { id }) => {
  const { count } = await db.accessToken.deleteMany({ where: { id, userId: user.id } });
  if (!count) throw notFound();
  return Response.json({ ok: true });
});
