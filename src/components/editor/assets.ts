"use client";
import type { Asset } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import { knownLooks, loadLooks, withSeries, type Looks } from "../series";
import { addAssets, useEditor } from "./store";

/**
 * Alle Albumfotos mit Gesichtern, Sperrvermerken und Serien. Ohne `measure` zählen nur schon gemessene Werte,
 * dann wird kein Foto neu geladen.
 */
export async function loadAssets(o: { measure: boolean; onProgress?: (text: string) => void; signal?: AbortSignal }): Promise<{ assets: Asset[]; looks: Looks }> {
  const { project } = useEditor.getState();
  const { assets } = await api<{ assets: Asset[] }>(`/api/projects/${project.id}/assets`, { body: {}, signal: o.signal });
  const ids = assets.map((a) => a.id);
  let looks: Looks = {};
  if (!project.series.off && project.albumId)
    looks = o.measure ? await loadLooks(project.albumId, ids, (n) => o.onProgress?.(`${n} von ${ids.length} Fotos geprüft …`), o.signal) : await knownLooks(project.albumId, ids);
  const marked = withSeries(assets, looks, useEditor.getState().project.series);
  addAssets(marked);
  return { assets: marked, looks };
}
