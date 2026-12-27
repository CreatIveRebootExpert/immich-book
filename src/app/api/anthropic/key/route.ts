import { z } from "zod";
import { AiError, verifyKey } from "@/lib/ai/claude";
import { sealAnthropicKey } from "@/lib/ai/key";
import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";

/** Prüft den Schlüssel, speichert ihn verschlüsselt und schaltet die Anordnung mit Claude ein. */
export const PUT = route(async (req, user) => {
  const { key } = z.object({ key: z.string().trim().min(10, "Bitte einen Schlüssel eingeben.").max(300).regex(/^[\x21-\x7e]+$/, "Der Schlüssel enthält ungültige Zeichen.") }).parse(await req.json());
  await verifyKey(key).catch((e: unknown) => { throw e instanceof AiError ? new HttpError(422, e.message) : e; });
  await db.user.update({ where: { id: user.id }, data: { anthropicKeyEnc: sealAnthropicKey(user.id, key), aiEnabled: true } });
  return Response.json({ ok: true });
});

export const PATCH = route(async (req, user) => {
  const { enabled } = z.object({ enabled: z.boolean() }).parse(await req.json());
  const { count } = await db.user.updateMany({ where: { id: user.id, ...(enabled ? { anthropicKeyEnc: { not: null } } : {}) }, data: { aiEnabled: enabled } });
  if (!count) throw new HttpError(422, "Bitte zuerst einen Anthropic-Schlüssel hinterlegen.", "no_ai_key");
  return Response.json({ ok: true });
});

export const DELETE = route(async (_req, user) => {
  await db.user.update({ where: { id: user.id }, data: { anthropicKeyEnc: null, aiEnabled: false } });
  return Response.json({ ok: true });
});
