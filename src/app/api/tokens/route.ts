import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";
import { createAccessToken } from "@/lib/tokens";

const MAX_TOKENS = 20;
const input = z.object({
  name: z.string().trim().min(1, "Bitte einen Namen eingeben.").max(60), canWrite: z.boolean(),
  days: z.number().int().min(1, "Die Gültigkeit muss mindestens einen Tag betragen.").max(365, "Länger als ein Jahr ist nicht vorgesehen."),
});
export const POST = route(async (req, user) => {
  const o = input.parse(await req.json());
  if ((await db.accessToken.count({ where: { userId: user.id } })) >= MAX_TOKENS) throw new HttpError(422, `Mehr als ${MAX_TOKENS} Zugänge sind nicht vorgesehen. Bitte zuerst einen widerrufen.`);
  return Response.json(await createAccessToken(user.id, o), { status: 201, headers: { "cache-control": "no-store" } });
});
