import "server-only";
import type { User } from "@prisma/client";
import { avoidBlocked } from "./book/blocked";
import { markSeries, type Look, type Measured, type SeriesSettings } from "./book/series";
import type { Asset } from "./book/types";
import { mapLimit } from "./immich/assets";
import { cached, peek } from "./imaging/cache";
import { lookAt } from "./imaging/look";
import { screenSource } from "./imaging/source";

const key = (id: string) => `look2|${id}`;

/** Misst jedes Foto einmal; was sich nicht laden lässt, bleibt ohne Werte und damit ohne Serie. */
export function measure(user: User, assets: Asset[]): Promise<Measured[]> {
  return mapLimit(assets, 4, async (a) => {
    try {
      const data = await cached(user.id, key(a.id), async () => Buffer.from(JSON.stringify(await lookAt(await screenSource(user, a.id), a.faces))));
      return { ...a, look: JSON.parse(data.toString()) as Look };
    } catch (e) {
      console.error("Foto lässt sich nicht messen:", (e as Error).message);
      return a;
    }
  });
}

/** Bereits gemessene Werte, ohne ein Foto neu zu laden */
export async function knownLooks(user: User, ids: string[]): Promise<Record<string, Look>> {
  const found = await mapLimit(ids, 16, async (id) => [id, await peek(user.id, key(id))] as const);
  return Object.fromEntries(found.flatMap(([id, data]) => (data ? [[id, JSON.parse(data.toString()) as Look]] : [])));
}

/** Fotos samt Vermerken zu gesperrten Personen und Serien, so wie die Anordnung sie braucht */
export async function annotate(user: User, assets: Asset[], blocked: string[], series: SeriesSettings): Promise<Asset[]> {
  const list = avoidBlocked(assets, blocked);
  return series.off ? list : markSeries(await measure(user, list), series.picks);
}
