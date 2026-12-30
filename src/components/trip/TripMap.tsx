"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Map as MapLibre, setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { bend, isLinked, onCurve, shortRange, stopDates, turns, unwrap, type Stop, type TripPlan } from "@/lib/book/trip";
import { transportArt } from "@/lib/design/transport";
import { api } from "@/lib/fetcher";
import { ModeIcon } from "./ModePicker";

// Unter dem Bundler findet maplibre seinen Worker nicht von selbst.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

/** Leerer Grund: Ohne Kartenbild bleiben Spots und Strecken trotzdem bedienbar. */
const EMPTY: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "grund", type: "background", paint: { "background-color": "#e9efec" } }] };
type XY = { x: number; y: number };

/** Punkte eines Kreises auf der Erdkugel */
function circle(s: Stop, lon: number): [number, number][] {
  const r = s.radius / 6_371_000, lat = (s.lat * Math.PI) / 180;
  return Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    const y = Math.asin(Math.sin(lat) * Math.cos(r) + Math.cos(lat) * Math.sin(r) * Math.cos(a));
    const x = Math.atan2(Math.sin(a) * Math.sin(r) * Math.cos(lat), Math.cos(r) - Math.sin(lat) * Math.sin(y));
    return [lon + (x * 180) / Math.PI, (y * 180) / Math.PI];
  });
}

export default function TripMap({ plan, activeStop, activeLeg, linking, onSpot, onLeg }: { plan: TripPlan; activeStop: string | null; activeLeg: string | null; linking: boolean; onSpot: (stop: Stop, spot: string, whole: boolean) => void; onLeg: (key: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState(false);

  // Zusammenhängende Längengrade, auch über die Datumsgrenze hinweg
  const lons = useMemo(() => {
    const list = unwrap(plan.spots.map((s) => s.lon));
    return new Map(plan.spots.map((s, i) => [s.id, list[i]]));
  }, [plan.spots]);
  const bounds = useMemo((): [number, number, number, number] => {
    const x = [...lons.values()], y = plan.spots.map((s) => s.lat);
    return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
  }, [lons, plan.spots]);
  const first = useRef(bounds);

  useEffect(() => {
    let live = true;
    const m = new MapLibre({
      container: box.current!, style: EMPTY, bounds: first.current, fitBoundsOptions: { padding: 70, maxZoom: 13 }, attributionControl: { compact: false },
      dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
      locale: { "Map.Title": "Karte der Reise", "NavigationControl.ZoomIn": "Karte vergrößern", "NavigationControl.ZoomOut": "Karte verkleinern" },
    });
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    const draw = () => redraw((n) => n + 1);
    m.on("move", draw);
    m.on("resize", draw);
    // Spots liegen im Browser über der Karte und rechnen mit flacher Projektion.
    m.on("style.load", () => m.setProjection({ type: "mercator" }));
    m.on("error", () => { if (live) setFailed(true); });
    m.once("load", () => { if (live) setMap(m); });
    api<{ style: string | null }>("/api/map").then((r) => { if (live && r.style) m.setStyle(r.style, { diff: false }); else if (live) setFailed(true); }, () => { if (live) setFailed(true); });
    return () => { live = false; m.remove(); };
  }, []);

  return (
    <div className="space-y-1">
      <div className="relative h-[26rem] overflow-hidden rounded-xl border border-line" data-testid="trip-map">
        <div ref={box} className="h-full w-full" />
        {map && createPortal(<Overlay map={map} plan={plan} lons={lons} middle={(bounds[0] + bounds[2]) / 2} activeStop={activeStop} activeLeg={activeLeg} linking={linking} onSpot={onSpot} onLeg={onLeg} />, map.getCanvasContainer())}
        <div className="absolute top-2 right-2 flex flex-col gap-1">
          <button type="button" className="btn btn-icon" aria-label="Karte vergrößern" onClick={() => map?.zoomIn()}>+</button>
          <button type="button" className="btn btn-icon" aria-label="Karte verkleinern" onClick={() => map?.zoomOut()}>−</button>
          <button type="button" className="btn btn-icon" aria-label="Ganze Reise zeigen" onClick={() => map?.fitBounds(bounds, { padding: 70, maxZoom: 13 })}>⤢</button>
        </div>
      </div>
      {failed && <p className="text-xs text-muted">Das Kartenbild ließ sich nicht vollständig laden. Spots und Strecken funktionieren trotzdem.</p>}
    </div>
  );
}

function Overlay({ map, plan, lons, middle, activeStop, activeLeg, linking, onSpot, onLeg }: { map: MapLibre; plan: TripPlan; lons: Map<string, number>; middle: number; activeStop: string | null; activeLeg: string | null; linking: boolean; onSpot: (stop: Stop, spot: string, whole: boolean) => void; onLeg: (key: string) => void }) {
  // Weltkopie, die gerade zu sehen ist
  const shift = Math.round((map.getCenter().lng - middle) / 360) * 360;
  const at = (lon: number, lat: number): XY => map.project([lon + shift, lat]);
  const lonOf = (s: Stop) => { const near = lons.get(s.spots[0].id)!; return s.lon + Math.round((near - s.lon) / 360) * 360; };
  const centers = new Map(plan.stops.map((s) => [s.id, at(lonOf(s), s.lat)]));
  const turn = turns(plan.legs);
  const legs = plan.legs.map((l, i) => {
    const a = centers.get(l.from.stop.id)!, b = centers.get(l.to.stop.id)!, c = bend(a, b, turn[i]);
    return { ...l, d: `M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}`, mid: onCurve(a, c, b, 0.5), length: Math.hypot(a.x - b.x, a.y - b.y) };
  });
  const photos = (s: Stop) => s.spots.reduce((n, x) => n + x.photos.length, 0);
  // Schilder weichen einander aus: Wer mehr Fotos hat, bleibt stehen, das ausgewählte immer.
  const shown: Stop[] = [];
  for (const s of [...plan.stops].sort((a, b) => Number(b.id === activeStop) - Number(a.id === activeStop) || photos(b) - photos(a))) {
    const p = centers.get(s.id)!;
    if (shown.every((o) => { const q = centers.get(o.id)!; return Math.abs(p.x - q.x) > 110 || Math.abs(p.y - q.y) > 44; })) shown.push(s);
  }
  return (
    <div className="absolute inset-0 text-ink">
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        {plan.stops.filter((s) => s.own || s.id === activeStop).map((s) => (
          <path key={s.id} d={`M${circle(s, lonOf(s)).map(([x, y]) => { const p = at(x, y); return `${p.x} ${p.y}`; }).join("L")}Z`} data-circle={s.id === activeStop || undefined}
            fill="var(--color-accent)" fillOpacity={s.id === activeStop ? 0.2 : 0.07} stroke="var(--color-accent)" strokeOpacity={s.id === activeStop ? 1 : 0.35} strokeWidth={s.id === activeStop ? 2 : 1} />
        ))}
        {plan.stops.flatMap((s) => s.spots.filter((x) => isLinked(s, x)).map((x) => {
          const a = centers.get(s.id)!, b = at(lons.get(x.id)!, x.lat);
          return <path key={x.id} data-link="" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="var(--color-accent)" strokeWidth={s.id === activeStop ? 2 : 1} strokeOpacity={s.id === activeStop ? 0.9 : 0.45} />;
        }))}
        {legs.map((l) => (
          <g key={l.key} fill="none" strokeLinecap="round">
            <path d={l.d} stroke="#fff" strokeOpacity={0.8} strokeWidth={5} />
            <path d={l.d} stroke="var(--color-accent)" strokeWidth={l.key === activeLeg ? 4 : 2.5} strokeDasharray={l.chosen ? undefined : "2 6"} />
            <path d={l.d} stroke="transparent" strokeWidth={16} className={linking ? undefined : "pointer-events-auto cursor-pointer"} onClick={() => onLeg(l.key)} />
          </g>
        ))}
      </svg>
      {plan.stops.flatMap((stop) => stop.spots.map((s) => {
        const p = at(lons.get(s.id)!, s.lat);
        return (
          <button key={s.id} type="button" className="absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full" style={{ left: p.x, top: p.y }}
            aria-label={`Fotospot ${stop.name}, ${shortRange(s.photos)}, ${s.photos.length} Fotos`} onClick={() => onSpot(stop, s.id, false)}>
            <span className={`block rounded-full border-2 border-white shadow ${linking ? "h-4 w-4" : "h-3 w-3"} ${linking && stop.id !== activeStop ? "opacity-70" : ""} ${stop.own ? "bg-accent" : "bg-warn"}`} />
          </button>
        );
      }))}
      {!linking && legs.filter((l) => l.length > 56 || l.key === activeLeg).map((l) => (
        <button key={l.key} type="button" className="btn absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 bg-panel p-0" style={{ left: l.mid.x, top: l.mid.y, background: l.key === activeLeg ? "var(--color-accent-soft)" : "#fff" }}
          aria-label={`Strecke ${l.from.stop.name} nach ${l.to.stop.name}: ${transportArt(l.mode).name}`} aria-pressed={l.key === activeLeg} onClick={() => onLeg(l.key)}><ModeIcon mode={l.mode} size={22} /></button>
      ))}
      {shown.map((s) => {
        const p = centers.get(s.id)!;
        return (
          <button key={s.id} type="button" className="absolute max-w-44 -translate-x-1/2 -translate-y-full cursor-pointer rounded-lg border bg-panel px-2 py-0.5 text-center text-xs leading-tight shadow" style={{ left: p.x, top: p.y - 10, borderColor: s.id === activeStop ? "var(--color-accent)" : "var(--color-line)" }}
            aria-label={`Sammelspot ${s.name || "ohne Namen"}`} aria-pressed={s.id === activeStop} onClick={() => onSpot(s, s.id, true)}>
            <span className="block truncate text-muted">{stopDates(s, plan.visits)}</span>
            {s.name && <b className="block truncate">{s.name}</b>}
          </button>
        );
      })}
    </div>
  );
}
