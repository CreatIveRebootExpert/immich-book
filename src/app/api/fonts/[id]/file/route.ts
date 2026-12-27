import { readFile } from "node:fs/promises";
import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { dataPath } from "@/lib/files";

export const GET = route<{ id: string }>(async (_req, user, { id }) => {
  const row = await db.font.findFirst({ where: { id, ownerId: user.id } });
  if (!row) throw notFound();
  return new Response(new Uint8Array(await readFile(dataPath("fonts", row.file))), {
    headers: { "content-type": row.format === "otf" ? "font/otf" : "font/ttf", "cache-control": "private, max-age=604800, immutable" },
  });
});
