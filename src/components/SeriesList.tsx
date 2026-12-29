"use client";
import Image from "next/image";
import { outOfSeries } from "@/lib/book/series";
import type { Asset } from "@/lib/book/types";
import { imageUrl } from "./render/PageLayer";

/** Jede Serie nebeneinander; ein Klick behält ein Foto oder lässt es weg. */
export function SeriesList({ assets, picks, onChange }: { assets: Asset[]; picks: Record<string, boolean>; onChange: (picks: Record<string, boolean>) => void }) {
  const groups = new Map<string, Asset[]>();
  for (const a of assets) if (a.series) groups.set(a.series.id, [...(groups.get(a.series.id) ?? []), a]);
  const series = [...groups.values()].map((g) => g.sort((a, b) => a.takenAt.localeCompare(b.takenAt))).sort((a, b) => a[0].takenAt.localeCompare(b[0].takenAt));
  if (!series.length) return <p className="text-muted">Keine Serien gefunden.</p>;
  const toggle = (a: Asset) => {
    const next = { ...picks }, keep = !a.series!.keep;
    // Was der Automatik entspricht, braucht keine eigene Wahl.
    if (keep === a.series!.auto) delete next[a.id];
    else next[a.id] = keep;
    onChange(next);
  };
  return (
    <div className="space-y-3">
      <p role="status">{series.length} Serien, {assets.filter(outOfSeries).length} Fotos bleiben draußen. Klick ein Foto an, um es zu behalten oder wegzulassen.</p>
      <ul className="max-h-[55vh] space-y-2 overflow-y-auto p-1" data-testid="series">
        {series.map((group, n) => (
          <li key={group[0].series!.id} className="flex flex-wrap gap-2 rounded-lg border border-line p-2 [content-visibility:auto] [contain-intrinsic-size:auto_8rem]">
            {group.map((a, i) => (
              <figure key={a.id} className="w-28">
                <button type="button" className="relative block h-24 w-28 cursor-pointer overflow-hidden rounded border border-line bg-paper aria-pressed:border-accent aria-pressed:ring-2 aria-pressed:ring-accent" aria-pressed={a.series!.keep} aria-label={`Serie ${n + 1}, Foto ${i + 1} behalten`} onClick={() => toggle(a)}>
                  <Image src={imageUrl(a.id, "thumb")} alt="" fill unoptimized sizes="7rem" loading="lazy" className={`object-contain ${a.series!.keep ? "" : "opacity-40"}`} />
                </button>
                <figcaption className="flex text-xs text-muted">
                  <span>{a.series!.auto ? "am besten" : a.favorite ? "Favorit" : ""}</span>
                  <a className="ml-auto underline" href={imageUrl(a.id, "large")} target="_blank" rel="noreferrer" aria-label={`Serie ${n + 1}, Foto ${i + 1} groß ansehen`}>groß</a>
                </figcaption>
              </figure>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
