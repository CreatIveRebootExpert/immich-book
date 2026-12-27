import "server-only";
import type { User } from "@prisma/client";
import { HttpError } from "../api";
import { decryptSecret } from "../crypto";
import { ImmichClient } from "./client";

export function immichFor(user: User) {
  if (!user.immichKeyEnc) throw new HttpError(422, "Bitte zuerst in den Einstellungen einen Immich-API-Key hinterlegen.", "immich_key_missing");
  let key: string;
  try {
    key = decryptSecret(user.immichKeyEnc, user.id);
  } catch {
    throw new HttpError(422, "Der gespeicherte Immich-API-Key ist nicht mehr lesbar. Bitte neu hinterlegen.", "immich_key_missing");
  }
  return new ImmichClient(key);
}
