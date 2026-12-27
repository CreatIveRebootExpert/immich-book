import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { discard } from "@/lib/files";

export const DELETE = route<{ id: string }>(async (_req, user, { id }) => {
  const row = await db.iccProfile.findFirst({ where: { id, ownerId: user.id } });
  if (!row) throw notFound();
  await db.iccProfile.delete({ where: { id } });
  await discard("icc", row.file);
  return Response.json({ ok: true });
});
