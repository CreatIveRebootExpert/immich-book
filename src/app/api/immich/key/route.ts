import { z } from "zod";
import { route } from "@/lib/api";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { ImmichClient } from "@/lib/immich/client";

export const PUT = route(async (req, user) => {
  const { key } = z.object({ key: z.string().trim().min(10, "Bitte einen API-Key eingeben.").max(300).regex(/^[\x21-\x7e]+$/, "Der API-Key enthält ungültige Zeichen.") }).parse(await req.json());
  const { name } = await new ImmichClient(key).verify();
  await db.user.update({ where: { id: user.id }, data: { immichKeyEnc: encryptSecret(key, user.id), immichUserName: name } });
  return Response.json({ name });
});

export const DELETE = route(async (_req, user) => {
  await db.user.update({ where: { id: user.id }, data: { immichKeyEnc: null, immichUserName: null } });
  return Response.json({ ok: true });
});
