import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { discard } from "@/lib/files";

export const DELETE = route<{ id: string }>(async (_req, user, { id }) => {
  const row = await db.font.findFirst({ where: { id, ownerId: user.id } });
  if (!row) throw notFound();
  await db.font.delete({ where: { id } });
  await discard("fonts", row.file);
  return Response.json({ ok: true });
});
