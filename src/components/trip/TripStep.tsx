"use client";
import dynamic from "next/dynamic";
import { useEffect, useId, useState } from "react";
import { isLinked, linkSpots, MAX_RADIUS, meters, MIN_RADIUS, placeName, shortRange, SPOT_RADIUS, stopDates, unlinkSpots, type Place, type Spot, type Stop, type Trip, type TripPlan } from "@/lib/book/trip";
import { transportArt } from "@/lib/design/transport";
import { api } from "@/lib/fetcher";
import type { PlaceHit } from "@/lib/immich/types";
import { dateRange } from "@/lib/layout/chapters";
import { useWebgl } from "../scene/support";
import { FramePicker } from "../FramePicker";
import { FRAME_KINDS, styleFrame } from "@/lib/design/frames";
import type { BookStyle } from "@/lib/book/types";
import { ModeIcon, ModePicker } from "./ModePicker";

// maplibre braucht den Browser und wird nur in diesem Schritt geladen.
const TripMap = dynamic(() => import("./TripMap"), { ssr: false, loading: () => <p className="p-6 text-muted">Karte wird geladen …</p> });

/** Geöffnet wird dort, wo geklickt wurde: unter der Karte oder im Eintrag der Liste. */
type Active = { where: string; stop: string; spot: string | null; /** Der nächste Klick auf der Karte verknüpft */ linking?: boolean } | { where: string; leg: string };
const MAP = "map";

const STEPS = 200;
const toRadius = (v: number) => { const r = MIN_RADIUS * (MAX_RADIUS / MIN_RADIUS) ** (v / STEPS), unit = 10 ** (Math.floor(Math.log10(r)) - 1); return Math.min(MAX_RADIUS, Math.round(r / unit) * unit); };
const toStep = (r: number) => Math.round((STEPS * Math.log(r / MIN_RADIUS)) / Math.log(MAX_RADIUS / MIN_RADIUS));
const distance = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km`);

export function TripStep({ plan, trip, onChange, titles, onTitle, pageOf, style }: {
  plan: TripPlan; trip: Trip; onChange: (t: Trip) => void; titles: Record<string, string>; onTitle: (id: string, title: string) => void; pageOf: (id: string) => string | null; /** Buchstil, nur für die Farben und den passenden Rahmen */ style: BookStyle;
}) {
  const [active, setActive] = useState<Active | null>(null);
  const webgl = useWebgl();
  const stop = active && "stop" in active ? plan.stops.find((s) => s.id === active.stop) : undefined;
  const leg = active && "leg" in active ? plan.legs.find((l) => l.key === active.leg) : undefined;

  const openStop = (where: string, s: Stop, spot: string | null) => setActive({ where, stop: s.id, spot });
  const toggleLeg = (where: string, key: string) => setActive(active && "leg" in active && active.leg === key && active.where === where ? null : { where, leg: key });
  /** Der zuletzt bearbeitete Sammelspot steht vorn und gewinnt bei Überschneidung. */
  const save = (p: Place, free: Spot[] = []) => onChange({ ...trip, places: [p, ...unlinkSpots(trip.places, free).filter((x) => x.id !== p.id)] });
  const asPlace = ({ id, name, lat, lon, radius, links }: Stop): Place => ({ id, name, lat, lon, radius, links });
  const edit = (s: Stop, patch: Partial<Place>) => save({ ...asPlace(s), ...patch });
  const link = (to: Stop, spots: Spot[]) => onChange({ ...trip, places: linkSpots(trip.places, asPlace(to), spots) });
  const unlink = (spots: Spot[]) => onChange({ ...trip, places: unlinkSpots(trip.places, spots) });
  const linking = !!stop && !!active && "stop" in active && !!active.linking;

  /** Klick auf der Karte: `whole` beim Schild eines Sammelspots, sonst auf einen einzelnen Punkt */
  const pick = (s: Stop, spot: string, whole: boolean) => {
    if (!linking) return openStop(MAP, s, spot);
    const one = s.spots.filter((x) => x.id === spot);
    if (s.id !== stop.id) link(stop, whole ? s.spots : one);
    else if (!whole && one.some((x) => isLinked(stop, x))) unlink(one);
  };

  const panel = (where: string) => {
    if (active?.where !== where) return null;
    if (leg) return <Panel title={`Verkehrsmittel von ${leg.from.stop.name || "Start"} nach ${leg.to.stop.name || "Ziel"}`} hideTitle onClose={() => setActive(null)}><ModePicker label="Verkehrsmittel" value={leg.mode} onChange={(m) => onChange({ ...trip, modes: { ...trip.modes, [leg.key]: m } })} /></Panel>;
    if (!stop || !("stop" in active)) return null;
    const spot = stop.spots.length > 1 && active.spot !== stop.id ? stop.spots.find((s) => s.id === active.spot) : undefined;
    return (
      <Panel title="Sammelspot" onClose={() => setActive(null)}>
        <PlaceForm key={stop.id} stop={stop} onChange={(patch) => edit(stop, patch)} />
        <Links stop={stop} plan={plan} onLink={(spots) => link(stop, spots)} onUnlink={unlink}>
          {where === MAP && <button type="button" className="btn" aria-pressed={linking} onClick={() => setActive({ ...active, linking: !linking })}>{linking ? "Verknüpfen beenden" : "Auf der Karte verknüpfen"}</button>}
        </Links>
        {linking && <p role="status" className="text-sm text-muted">Ein Klick auf einen Punkt nimmt ihn in diesen Sammelspot auf, ein Klick auf ein Schild den ganzen Sammelspot. Noch ein Klick auf einen verknüpften Punkt löst ihn wieder.</p>}
        <div className="flex flex-wrap gap-2">
          {spot && <button type="button" className="btn" onClick={() => { save({ id: spot.id, name: placeName(spot.photos), lat: spot.lat, lon: spot.lon, radius: SPOT_RADIUS, links: [] }, [spot]); setActive({ where, stop: spot.id, spot: spot.id }); }}>Eigener Sammelspot für diesen Punkt</button>}
          {stop.own && <button type="button" className="btn btn-danger" onClick={() => { onChange({ ...trip, places: trip.places.filter((p) => p.id !== stop.id) }); setActive(null); }}>Sammelspot auflösen</button>}
        </div>
      </Panel>
    );
  };

  return (
    <div className="space-y-4">
      {webgl === false
        ? <p className="text-muted">Dieser Browser kann die Karte nicht zeichnen. In der Liste lässt sich trotzdem alles einstellen.</p>
        : webgl && <TripMap plan={plan} activeStop={stop?.id ?? null} activeLeg={leg?.key ?? null} linking={linking} onSpot={pick} onLeg={(key) => toggleLeg(MAP, key)} />}
      {panel(MAP)}
      <fieldset className="space-y-1">
        <legend className="label">Im gedruckten Buch</legend>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={trip.icons} onChange={(e) => onChange({ ...trip, icons: e.target.checked })} />Verkehrsmittel der Anreise auf der Kapitelseite</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={trip.route} onChange={(e) => onChange({ ...trip, route: e.target.checked })} />Eigene Seite mit der Reiseroute</label>
        {trip.route && (
          <div className="space-y-1 pt-2">
            <p className="label">Rahmen der Karte</p>
            <FramePicker label="Rahmen der Karte" value={trip.frame ?? "auto"} style={style} extra={[{ value: "auto", name: `Zum Stil: ${FRAME_KINDS[styleFrame(style)].name}`, art: styleFrame(style) }, { value: "none", name: "Ohne, ganze Seite", art: "none" }]} onPick={(v) => onChange({ ...trip, frame: v === "auto" ? undefined : v })} />
          </div>
        )}
      </fieldset>
      <ol className="space-y-2" aria-label="Kapitel">
        {plan.visits.map((v, i) => {
          const before = plan.legs[i - 1], page = pageOf(v.id), here = `visit-${v.id}`, way = before && `leg-${before.key}`;
          return (
            <li key={v.id} className="space-y-2">
              {before && (
                <div className="flex flex-wrap items-center gap-2 pl-3">
                  <button type="button" className={`btn px-2.5 ${before.chosen ? "" : "border-dashed"}`} aria-expanded={active?.where === way} aria-label={`Strecke ${before.from.stop.name} nach ${v.stop.name}: ${transportArt(before.mode).name}`} onClick={() => toggleLeg(way, before.key)}><ModeIcon mode={before.mode} /></button>
                </div>
              )}
              {before && panel(way)}
              <div className="flex items-end gap-2">
                <label className="block min-w-0 flex-1">
                  <span className="label">{i + 1}. {dateRange(v.photos)} · {v.photos.length} {v.photos.length === 1 ? "Foto" : "Fotos"}{page ? ` · ${page}` : ""}</span>
                  <input className="field" maxLength={60} aria-label={`Titel von Kapitel ${i + 1}`} value={titles[v.id] ?? v.stop.name} placeholder={v.stop.name || "Ort oder Titel"} onChange={(e) => onTitle(v.id, e.target.value)} />
                </label>
                <button type="button" className="btn" aria-expanded={active?.where === here} aria-label={`Sammelspot von Kapitel ${i + 1} bearbeiten`} onClick={() => (active?.where === here ? setActive(null) : openStop(here, v.stop, null))}>Ort und Radius</button>
              </div>
              {panel(here)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Panel({ title, hideTitle, onClose, children }: { title: string; hideTitle?: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-line bg-panel/70 p-3" aria-label={title} data-testid="trip-panel">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-3">{!hideTitle && <h3 className="font-semibold">{title}</h3>}{children}</div>
        <button type="button" className="btn btn-icon" aria-label="Schließen" onClick={onClose}>×</button>
      </div>
    </section>
  );
}

const count = (n: number) => `${n} ${n === 1 ? "Foto" : "Fotos"}`;
const spotLabel = (s: Spot) => [placeName(s.photos), shortRange(s.photos), count(s.photos.length)].filter(Boolean).join(" · ");

/** Spots einzeln aufnehmen und lösen, wenn der Radius zu viel oder zu wenig träfe */
function Links({ stop, plan, onLink, onUnlink, children }: { stop: Stop; plan: TripPlan; onLink: (s: Spot[]) => void; onUnlink: (s: Spot[]) => void; children: React.ReactNode }) {
  const linked = stop.spots.filter((s) => isLinked(stop, s)), others = plan.stops.filter((s) => s.id !== stop.id);
  const choose = (value: string) => { const [id, spot] = value.split("|"), from = others.find((s) => s.id === id); if (from) onLink(spot ? from.spots.filter((s) => s.id === spot) : from.spots); };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        {others.length > 0 && (
          <label className="block min-w-0 flex-1">
            <span className="label">Weitere Punkte verknüpfen, ohne den Radius zu ändern</span>
            <select className="field" value="" onChange={(e) => choose(e.target.value)}>
              <option value="">Punkt oder Sammelspot wählen …</option>
              {others.map((o) => (
                <optgroup key={o.id} label={`${o.name || "Ohne Namen"}, ${stopDates(o, plan.visits)}`}>
                  <option value={o.id}>{o.spots.length > 1 ? `Alle ${o.spots.length} Punkte von ${o.name || "hier"}` : spotLabel(o.spots[0])}</option>
                  {o.spots.length > 1 && o.spots.map((s) => <option key={s.id} value={`${o.id}|${s.id}`}>{spotLabel(s)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {children}
      </div>
      {linked.length > 0 && (
        <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto" aria-label="Verknüpfte Punkte">
          {linked.map((s) => <li key={s.id}><button type="button" className="btn px-2 py-0.5 text-xs" aria-label={`Verknüpfung lösen: ${spotLabel(s)}`} onClick={() => onUnlink([s])}>{spotLabel(s)} ×</button></li>)}
        </ul>
      )}
    </div>
  );
}

function PlaceForm({ stop, onChange }: { stop: Stop; onChange: (p: Partial<Place>) => void }) {
  const list = useId();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  useEffect(() => {
    if (query.trim().length < 2) return;
    const c = new AbortController();
    const timer = setTimeout(() => { api<{ places: PlaceHit[] }>(`/api/places?name=${encodeURIComponent(query.trim())}`, { signal: c.signal }).then((r) => setHits(r.places), () => {}); }, 300);
    return () => { clearTimeout(timer); c.abort(); };
  }, [query]);

  // Erst die Orte der Fotos, dann die Ortssuche, das Nächste zuerst
  const count = new Map<string, number>();
  for (const p of stop.spots.flatMap((s) => s.photos)) { const name = p.place?.split(",")[0]; if (name) count.set(name, (count.get(name) ?? 0) + 1); }
  const found = hits.map((h) => ({ name: h.name, label: [h.region, distance(meters(h, stop))].filter(Boolean).join(", "), away: meters(h, stop) })).sort((a, b) => a.away - b.away);
  const options = new Map([...[...count].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, label: `${n} Fotos` })), ...found].slice(0, 12).reverse().map((o) => [o.name, o.label]));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="label">Name</span>
        <input className="field" list={list} maxLength={60} value={stop.name} autoComplete="off" onChange={(e) => { setQuery(e.target.value); onChange({ name: e.target.value }); }} />
        <datalist id={list}>{[...options].reverse().map(([name, label]) => <option key={name} value={name}>{label}</option>)}</datalist>
      </label>
      <label className="block">
        <span className="label">Radius: {distance(stop.radius)}</span>
        <input type="range" className="w-full accent-accent" min={0} max={STEPS} value={toStep(stop.radius)} aria-valuetext={distance(stop.radius)} aria-label="Radius" onChange={(e) => onChange({ radius: toRadius(Number(e.target.value)) })} />
      </label>
    </div>
  );
}
