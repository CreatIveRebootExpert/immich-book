import { create } from "fontkit";
import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";
import { readUpload, store } from "@/lib/files";
import { FONTS } from "@/lib/fonts/catalog";

export const POST = route(async (req, user) => {
  const { data } = await readUpload(req, 15 * 1024 * 1024);
  const magic = data.toString("latin1", 0, 4);
  const format = magic === "OTTO" ? "otf" : magic === "\0\x01\0\0" || magic === "true" ? "ttf" : null;
  if (!format) throw new HttpError(400, "Bitte eine TTF- oder OTF-Datei hochladen.");
  let name = "";
  try {
    const font = create(data);
    if (!("layout" in font)) throw new Error();
    font.layout("Äß");
    name = `${font.familyName ?? ""} ${/^regular$/i.test(font.subfamilyName ?? "") ? "" : (font.subfamilyName ?? "")}`;
  } catch {
    throw new HttpError(400, "Die Schriftdatei ist beschädigt oder wird nicht unterstützt.");
  }
  const family = name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "Eigene Schrift";
  if (FONTS.some((f) => f.family === family) || (await db.font.findFirst({ where: { ownerId: user.id, family } }))) throw new HttpError(409, `Die Schrift „${family}“ gibt es schon.`);
  const row = await db.font.create({ data: { ownerId: user.id, family, format, file: await store("fonts", format, data) } });
  return Response.json({ id: row.id, family });
});
