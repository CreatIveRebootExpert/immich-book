import "server-only";
import type { User } from "@prisma/client";
import type { Asset } from "../book/types";
import { immichFor } from "./for-user";
import type { Face } from "./types";

const TTL = 10 * 60_000;
const faceCache = new Map<string, { at: number; faces: Face[] }>();

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/** Fotos des Albums samt Gesichtern; ohne ids alle. Fotos außerhalb des Albums werden nicht geliefert. Koordinaten braucht nur der Assistent. */
export async function albumAssets(user: User, albumId: string, ids?: string[], withGps = false): Promise<Asset[]> {
  const immich = immichFor(user);
  const { photos } = await immich.albumPhotos(albumId, withGps);
  const wanted = ids ? photos.filter((p) => ids.includes(p.id)) : photos;
  return mapLimit(wanted, 8, async (p) => {
    const key = `${user.id}|${p.id}`;
    const hit = faceCache.get(key);
    if (hit && Date.now() - hit.at < TTL) return { ...p, faces: hit.faces };
    const faces = await immich.faces(p.id);
    if (faceCache.size > 20_000) faceCache.clear();
    faceCache.set(key, { at: Date.now(), faces });
    return { ...p, faces };
  });
}

const peopleCache = new Map<string, { at: number; names: string[] }>();
/**
 * Alle Namen, die ohne Freigabe verborgen bleiben müssen: Personen aus Immich und aus den gespeicherten Bilddaten.
 * Lässt sich die Liste nicht lesen, scheitert der Aufruf, statt Namen durchzulassen.
 */
export async function knownPeople(user: User, assets: Record<string, Asset> = {}): Promise<string[]> {
  let hit = peopleCache.get(user.id);
  if (!hit || Date.now() - hit.at > TTL) peopleCache.set(user.id, (hit = { at: Date.now(), names: await immichFor(user).peopleNames() }));
  return [...new Set([...hit.names, ...Object.values(assets).flatMap((a) => [...a.people, ...(a.faces ?? []).flatMap((f) => (f.name ? [f.name] : []))])])];
}
