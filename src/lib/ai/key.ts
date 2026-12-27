import "server-only";
import type { User } from "@prisma/client";
import { HttpError } from "../api";
import { decryptSecret, encryptSecret } from "../crypto";

const context = (userId: string) => `${userId}|anthropic`;
export const sealAnthropicKey = (userId: string, key: string) => encryptSecret(key, context(userId));

/** Die Anordnung mit Claude gibt es nur, wenn der Nutzer sie eingeschaltet und einen eigenen Key hinterlegt hat. */
export const aiReady = (user: Pick<User, "aiEnabled" | "anthropicKeyEnc">) => user.aiEnabled && !!user.anthropicKeyEnc;

export function anthropicKeyFor(user: User): string {
  if (!aiReady(user)) throw new HttpError(422, "Die Anordnung mit Claude ist nicht eingeschaltet. Das geht in den Einstellungen.", "no_ai_key");
  try {
    return decryptSecret(user.anthropicKeyEnc!, context(user.id));
  } catch {
    throw new HttpError(422, "Der gespeicherte Anthropic-Schlüssel ist nicht mehr lesbar. Bitte neu hinterlegen.", "no_ai_key");
  }
}
