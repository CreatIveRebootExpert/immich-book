"use client";
import { useEffect, useState } from "react";
import type { SeriesSettings } from "@/lib/book/series";
import type { Asset } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import { withSeries, type Looks } from "../series";
import { SeriesList } from "../SeriesList";
import { loadAssets } from "./assets";
import { addAssets, useEditor } from "./store";
import { Dialog } from "./ui";

/** Speichert die Einstellung je Buch; die Markierungen folgen sofort. */
export async function saveSeries(series: SeriesSettings) {
  const { project } = useEditor.getState();
  await api(`/api/projects/${project.id}`, { method: "PATCH", body: { series } });
  useEditor.setState((s) => ({ project: { ...s.project, series } }));
}

export function SeriesDialog({ onClose }: { onClose: () => void }) {
  const series = useEditor((s) => s.project.series);
  const [data, setData] = useState<{ assets: Asset[]; looks: Looks } | null>(null);
  const [progress, setProgress] = useState("Fotos und Gesichter werden gelesen …");
  const [error, setError] = useState("");

  useEffect(() => {
    if (series.off) return;
    const c = new AbortController();
    loadAssets({ measure: true, onProgress: setProgress, signal: c.signal }).then(setData, (e: Error) => { if (!c.signal.aborted) setError(e.message); });
    return () => c.abort();
  }, [series.off]);

  async function save(next: SeriesSettings) {
    setError("");
    try {
      await saveSeries(next);
      if (data) {
        const assets = withSeries(data.assets.map((a) => ({ ...a, series: undefined })), data.looks, next);
        setData({ ...data, assets });
        addAssets(assets);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog title="Serien" onClose={onClose} wide>
      <div className="space-y-3">
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={!series.off} onChange={(e) => void save({ ...series, off: !e.target.checked })} /><span>Aus Serien nur das beste Foto</span></label>
        {!series.off && !data && !error && <p role="status" className="text-muted">{progress}</p>}
        {!series.off && data && <SeriesList assets={data.assets} picks={series.picks} onChange={(picks) => void save({ ...series, picks })} />}
        <p className="text-muted">„Anordnen“ verteilt das Buch nach deiner Wahl neu.</p>
        {error && <p role="alert" className="text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
