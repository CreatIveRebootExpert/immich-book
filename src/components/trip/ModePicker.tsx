"use client";
import { TRAVEL_MODES, type TravelMode } from "@/lib/book/trip";
import { transportArt, transportId } from "@/lib/design/transport";
import { ornamentNodes } from "@/lib/render/page";
import { toReact } from "../render/react";

export function ModeIcon({ mode, size = 20 }: { mode: TravelMode; size?: number }) {
  const nodes = ornamentNodes({ id: mode, type: "ornament", ornament: transportId(mode), art: null, x: 0, y: 0, w: 24, h: 24, rotation: 0, opacity: 1, across: "no", color: "#1f6f64", flip: false });
  return <svg viewBox="0 0 24 24" width={size} height={size} className="pointer-events-none shrink-0" aria-hidden>{nodes.map((n, i) => toReact(n, i))}</svg>;
}

/** Verkehrsmittel einer Strecke. Sichtbar sind nur die Icons, der Name steht allein für Vorleseprogramme da. */
export function ModePicker({ label, value, onChange }: { label: string; value: TravelMode; onChange: (m: TravelMode) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {TRAVEL_MODES.map((m) => (
        <button key={m} type="button" className="btn px-2.5" aria-label={transportArt(m).name} aria-pressed={m === value} onClick={() => onChange(m)}><ModeIcon mode={m} size={24} /></button>
      ))}
    </div>
  );
}
