import { route } from "@/lib/api";
import { immichFor } from "@/lib/immich/for-user";

/** Kartenstil für den Buch-Assistenten; null, wenn Immich keinen nennt. */
export const GET = route(async (_req, user) => Response.json({ style: await immichFor(user).mapStyle() }));
