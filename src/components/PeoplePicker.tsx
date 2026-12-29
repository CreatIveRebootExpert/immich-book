"use client";
import Image from "next/image";
import { avoidBlocked, CROWD, leftOut } from "@/lib/book/blocked";
import type { Asset } from "@/lib/book/types";

/** Die Personen auf den Fotos, zum Sperren. Gesichter ohne Person in Immich erscheinen nicht. */
export function PeoplePicker({ assets, blocked, onChange }: { assets: Asset[]; blocked: string[]; onChange: (ids: string[]) => void }) {
  const found = new Map<string, { name: string | null; photos: Set<string> }>();
  for (const a of assets)
    for (const f of a.faces ?? []) {
      if (!f.person) continue;
      const p = found.get(f.person) ?? { name: f.name, photos: new Set<string>() };
      p.photos.add(a.id);
      found.set(f.person, p);
    }
  const people = [...found].sort((a, b) => b[1].photos.size - a[1].photos.size);
  const result = avoidBlocked(assets, blocked);
  const dropped = result.filter(leftOut).length, cut = result.filter((a) => a.avoid?.keep).length;
  if (!people.length) return <p className="text-muted">Immich hat auf diesen Fotos keine Personen erkannt.</p>;
  return (
    <div className="space-y-3">
      <p>Wen möchtest du nicht im Buch haben? Fotos ab {CROWD} Gesichtern bleiben, wie sie sind. Sonst wird die Person weggeschnitten oder, wenn das nicht geht, das Foto weggelassen.</p>
      <ul className="flex flex-wrap gap-3" data-testid="people">
        {people.map(([id, p], i) => {
          const off = blocked.includes(id);
          return (
            <li key={id}>
              <button type="button" className="w-24 cursor-pointer rounded-lg border border-line p-2 text-center aria-pressed:border-danger aria-pressed:ring-2 aria-pressed:ring-danger" aria-pressed={off} aria-label={`${p.name ?? `Unbenannte Person ${i + 1}`} sperren`}
                onClick={() => onChange(off ? blocked.filter((b) => b !== id) : [...blocked, id])}>
                <span className="relative mx-auto block h-16 w-16 overflow-hidden rounded-full bg-paper"><Image src={`/api/people/${id}/thumbnail`} alt="" fill unoptimized sizes="4rem" className={`object-cover ${off ? "grayscale" : ""}`} /></span>
                <b className="block truncate">{p.name ?? "Ohne Namen"}</b>
                <span className={`block text-xs ${off ? "text-danger" : "text-muted"}`}>{off ? "gesperrt" : `${p.photos.size} Fotos`}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {blocked.length > 0 && <p role="status">{dropped} Fotos werden weggelassen, {cut} ohne die Person beschnitten.</p>}
    </div>
  );
}
