import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";
import { parseIcc } from "@/lib/export/icc";
import { readUpload, store } from "@/lib/files";

export const GET = route(async (_req, user) =>
  Response.json({ profiles: await db.iccProfile.findMany({ where: { ownerId: user.id }, select: { id: true, name: true, colorSpace: true } }) }),
);

export const POST = route(async (req, user) => {
  const { data } = await readUpload(req, 10 * 1024 * 1024);
  const info = parseIcc(data);
  if (!info) throw new HttpError(400, "Das ist keine gültige ICC-Datei.");
  if (info.colorSpace !== "CMYK" || info.deviceClass !== "prtr") throw new HttpError(400, `Benötigt wird ein CMYK-Druckprofil, die Datei beschreibt „${info.colorSpace}“.`);
  const file = await store("icc", "icc", data);
  const row = await db.iccProfile.create({ data: { ownerId: user.id, name: info.name, colorSpace: info.colorSpace, file } });
  return Response.json({ id: row.id, name: row.name });
});
