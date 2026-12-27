"use client";
import type { Cover, PrintSettings } from "@/lib/book/types";
import { Num } from "./editor/ui";

/** Eigener Umschlagbogen; ohne ihn sind erste und letzte Seite das Äußere des Buchs. */
export function CoverForm({ value, onChange }: { value: PrintSettings; onChange: (cover: Cover | null) => void }) {
  const c = value.cover;
  const put = (o: Partial<Cover>) => c && onChange({ ...c, ...o });
  const num = (key: "width" | "height" | "bleed" | "safe" | "gutter", label: string, step = 0.5) => <Num label={label} unit="mm" step={step} value={c![key]} onChange={(v) => put({ [key]: v })} />;
  return (
    <fieldset className="space-y-3 rounded-lg border border-line p-3">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" className="accent-accent" checked={!!c} onChange={(e) => onChange(e.target.checked ? { width: value.width, height: value.height, bleed: value.bleed, safe: value.safe, gutter: value.gutter, spine: 0, spineText: "", spineColor: null } : null)} />
        Eigener Umschlag mit Buchrücken
      </label>
      {c && (
        <>
          <Num label="Bundstärke (B)" unit="mm" step={0.1} min={0} max={100} value={c.spine} onChange={(spine) => put({ spine })} />
          <p className={`text-xs ${c.spine ? "text-muted" : "text-warn"}`}>Die Breite des Buchrückens hängt von Seitenzahl und Papier ab. Du findest sie in den Produktdetails der Druckerei. Prüfe sie erneut, wenn sich die Seitenzahl ändert.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Text auf dem Buchrücken</span><input className="field" maxLength={120} value={c.spineText} onChange={(e) => put({ spineText: e.target.value })} /></label>
            <div>
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={!c.spineColor} onChange={(e) => put({ spineColor: e.target.checked ? null : "#ffffff" })} />Farbe wie Titelseite</label>
              {c.spineColor && <input type="color" aria-label="Farbe des Buchrückens" className="mt-1 h-8 w-full" value={c.spineColor} onChange={(e) => put({ spineColor: e.target.value })} />}
            </div>
          </div>
          <details>
            <summary className="cursor-pointer text-muted">Maße des Umschlags: je Deckel {c.width} × {c.height} mm, {c.bleed} mm Beschnitt</summary>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">{num("width", "Deckelbreite")}{num("height", "Deckelhöhe")}{num("bleed", "Beschnitt")}{num("safe", "Sicherheitsabstand")}{num("gutter", "Abstand zum Rücken")}</div>
          </details>
        </>
      )}
    </fieldset>
  );
}
