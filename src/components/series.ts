"use client";
import type { Look, SeriesSettings } from "@/lib/book/series";
import { markSeries } from "@/lib/book/series";
import type { Asset } from "@/lib/book/types";
import { api } from "@/lib/fetcher";

const BATCH = 24;
export type Looks = Record<string, Look>;

/** Misst die Fotos in Paketen und meldet den Fortschritt. */
export async function loadLooks(albumId: string, ids: string[], onProgress?: (done: number) => void, signal?: AbortSignal): Promise<Looks> {
  const looks: Looks = {};
  for (let i = 0; i < ids.length; i += BATCH) {
    Object.assign(looks, (await api<{ looks: Looks }>(`/api/albums/${albumId}/looks`, { body: { ids: ids.slice(i, i + BATCH) }, signal })).looks);
    onProgress?.(Math.min(ids.length, i + BATCH));
  }
  return looks;
}

/** Nur was schon gemessen ist */
export const knownLooks = async (albumId: string, ids: string[]) => (await api<{ looks: Looks }>(`/api/albums/${albumId}/looks`, { body: { ids, cachedOnly: true } })).looks;

export const withSeries = (assets: Asset[], looks: Looks, settings: SeriesSettings) =>
  settings.off ? assets : markSeries(assets.map((a) => ({ ...a, look: looks[a.id] })), settings.picks);
