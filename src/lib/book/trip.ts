import { z } from "zod";
import { FRAMES } from "../design/frames";
import { overSea, type World } from "../geo/world";
import type { Asset } from "./types";

/*
 * Reise: Aus den Koordinaten der Fotos werden Spots, daraus Sammelspots, Besuche (= Kapitel) und Strecken.
 * Browser und Server rechnen mit denselben Funktionen auf derselben Fotoauswahl und kommen so zum selben Buch.
 */

export const TRAVEL_MODES = ["foot", "bike", "motorcycle", "car", "bus", "train", "cablecar", "ship", "plane"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** Umkreis eines Fotospots und kleinster sinnvoller Sammelspot in Metern */
export const SPOT_RADIUS = 250;
export const MIN_RADIUS = 100;
export const MAX_RADIUS = 100_000;

export const placeSchema = z.object({
  id: z.string().min(1).max(64), name: z.string().trim().max(60).default(""),
  lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), radius: z.number().min(MIN_RADIUS).max(MAX_RADIUS),
  /** Einzeln verknüpfte Fotospots außerhalb des Radius; sie gehen vor jedem Radius */
  links: z.array(z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })).max(1000).default([]),
});
export type Place = z.infer<typeof placeSchema>;

export const tripSchema = z.object({
  /** Bei Überschneidung gewinnt der vordere, also der zuletzt bearbeitete. */
  places: z.array(placeSchema).max(1000),
  /** Selbst gewählte Verkehrsmittel, nach `Leg.key` */
  modes: z.record(z.string().max(80), z.enum(TRAVEL_MODES)).default({}),
  /** Verkehrsmittel auf der Kapitelseite */
  icons: z.boolean().default(false),
  /** Seite mit der Reiseroute hinter dem Titel */
  route: z.boolean().default(false),
  /** Rahmen der Karte auf dieser Seite; ohne Angabe passend zum Buchstil */
  frame: z.enum([...FRAMES, "none"]).optional(),
});
export type Trip = z.infer<typeof tripSchema>;

type Point = { lat: number; lon: number };
export type Spot = Point & { /** Kennung des ersten Fotos */ id: string; photos: Asset[] };
/** Ein Sammelspot mit Fotos oder ein einzelner Spot, der zu keinem gehört */
export type Stop = Place & { own: boolean; spots: Spot[] };
export type Visit = { /** Kennung des ersten Fotos */ id: string; stop: Stop; photos: Asset[] };
export type Leg = { key: string; from: Visit; to: Visit; km: number; hours: number | null; mode: TravelMode; chosen: boolean };
export type TripPlan = { spots: Spot[]; stops: Stop[]; visits: Visit[]; legs: Leg[] };

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Luftlinie in Metern */
export function meters(a: Point, b: Point): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const byTime = (photos: Asset[]) => [...photos].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
const time = (a: Asset) => Date.parse(a.takenAt) || 0;

/** Fasst Fotos im Umkreis von SPOT_RADIUS zusammen. Fotos ohne Koordinaten gehören zum zeitlich nächsten mit. */
export function findSpots(photos: Asset[]): Spot[] {
  const list = byTime(photos);
  const spots: Spot[] = [];
  const at: (Spot | undefined)[] = list.map(({ gps }) => {
    if (!gps) return undefined;
    let best: Spot | undefined, near = SPOT_RADIUS;
    for (const s of spots) {
      // Ein Grad Breite sind 111 km, das spart fast alle genauen Rechnungen.
      if (Math.abs(s.lat - gps.lat) > 0.01) continue;
      const d = meters(s, gps);
      if (d <= near) { best = s; near = d; }
    }
    if (!best) spots.push((best = { id: "", lat: gps.lat, lon: gps.lon, photos: [] }));
    return best;
  });
  if (!spots.length) return [];
  let before = -1;
  const after = new Array<number>(list.length);
  for (let i = list.length - 1, next = -1; i >= 0; i--) { if (at[i]) next = i; after[i] = next; }
  list.forEach((p, i) => {
    if (at[i]) before = i;
    const next = after[i];
    const from = before < 0 ? next : next < 0 || time(p) - time(list[before]) <= time(list[next]) - time(p) ? before : next;
    at[from]!.photos.push(p);
  });
  for (const s of spots) s.id = s.photos[0].id;
  return spots;
}

/** Häufigster Ort der Fotos, ohne Land */
export function placeName(photos: Asset[]): string {
  const count = new Map<string, number>();
  for (const p of photos) if (p.place) count.set(p.place, (count.get(p.place) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0].split(",")[0].slice(0, 60) ?? "";
}

/** Sammelspots als Ausgangspunkt: um die Spots mit den meisten Fotos, je größer die Reise, desto weiter. */
export function suggestPlaces(spots: Spot[]): Place[] {
  if (!spots.length) return [];
  const lons = unwrap(spots.map((s) => s.lon)), lats = spots.map((s) => s.lat);
  const width = (Math.max(...lons) - Math.min(...lons)) * Math.cos(rad((Math.max(...lats) + Math.min(...lats)) / 2)), height = Math.max(...lats) - Math.min(...lats);
  const radius = Math.round(Math.min(15_000, Math.max(3_000, (Math.hypot(width, height) * 111_000) / 25)) / 500) * 500;
  let open = [...spots].sort((a, b) => b.photos.length - a.photos.length);
  const out: Place[] = [];
  while (open.length) {
    const [center] = open;
    const inside = open.filter((s) => meters(center, s) <= radius);
    open = open.filter((s) => !inside.includes(s));
    out.push({ id: center.id, name: placeName(inside.flatMap((s) => s.photos)), lat: center.lat, lon: center.lon, radius, links: [] });
  }
  return out;
}

/** Spots liegen weiter als SPOT_RADIUS auseinander, eine Verknüpfung trifft daher genau einen. */
export const isLinked = (place: Pick<Place, "links">, spot: Point) => place.links.some((l) => meters(l, spot) <= SPOT_RADIUS);
/** Löst Spots aus allen Verknüpfungen. */
export const unlinkSpots = (places: Place[], spots: Point[]): Place[] =>
  places.map((p) => { const links = p.links.filter((l) => !spots.some((s) => meters(l, s) <= SPOT_RADIUS)); return links.length === p.links.length ? p : { ...p, links }; });
/** Nimmt Spots einzeln in einen Sammelspot auf, ohne dessen Radius zu ändern. */
export function linkSpots(places: Place[], target: Place, spots: Point[]): Place[] {
  const [free, ...rest] = unlinkSpots([target, ...places.filter((p) => p.id !== target.id)], spots);
  return [{ ...free, links: [...free.links, ...spots.map(({ lat, lon }) => ({ lat, lon }))] }, ...rest];
}

const FAR_PAUSE_H = 8;
/** Schneller als jede Fähre, und weiter, als man meist mit dem Schiff fährt */
const SHIP_KMH = 60, SHIP_KM = 500;
/**
 * Grobe Schätzung. Die Zeit zwischen zwei Fotos enthält Aufenthalte, das Tempo ist also nur eine Untergrenze.
 * Nach einer langen Pause sagt sie nichts mehr aus, dann zählt nur die Entfernung.
 * Übers Meer (`sea`) geht es nur mit Schiff oder Flugzeug; ganz kurze Wege können eine Ungenauigkeit der Küste sein.
 */
export function guessMode(km: number, hours: number | null, sea = false): TravelMode {
  if (sea && km >= 3) return km > SHIP_KM || (hours !== null && hours > 0 && km / hours > SHIP_KMH) ? "plane" : "ship";
  if (km < 1) return "foot";
  if (hours === null || hours <= 0 || hours >= FAR_PAUSE_H) return km < 2 ? "foot" : km > 1000 ? "plane" : "car";
  const speed = km / hours;
  if (km > 1500 || speed > 250 || (km > 800 && speed > 120)) return "plane";
  if (km > 80 && speed > 110) return "train";
  if (km <= 5 && speed <= 7) return "foot";
  if (km <= 30 && speed > 7 && speed <= 22) return "bike";
  return "car";
}

/** Rechnet aus Fotos und Angaben die ganze Reise; ohne `world` weiß die Schätzung nichts vom Meer. Erwartet die fertige Auswahl, ohne gesperrte und aussortierte Fotos. */
export function planTrip(photos: Asset[], trip: Pick<Trip, "places" | "modes">, world?: World | null): TripPlan {
  const spots = findSpots(photos);
  const stops = new Map<string, Stop>();
  const stopOf = new Map<string, Stop>();
  for (const s of spots) {
    const place = trip.places.find((p) => isLinked(p, s)) ?? trip.places.find((p) => meters(p, s) <= p.radius);
    const key = place ? `p${place.id}` : `s${s.id}`;
    const stop: Stop = stops.get(key) ?? { ...(place ?? { id: s.id, name: placeName(s.photos), lat: s.lat, lon: s.lon, radius: SPOT_RADIUS, links: [] }), own: !!place, spots: [] };
    stop.spots.push(s);
    stops.set(key, stop);
    for (const p of s.photos) stopOf.set(p.id, stop);
  }
  const visits: Visit[] = [];
  for (const p of spots.length ? byTime(photos) : []) {
    const stop = stopOf.get(p.id)!;
    const last = visits.at(-1);
    if (last?.stop === stop) last.photos.push(p);
    else visits.push({ id: p.id, stop, photos: [p] });
  }
  const legs = visits.slice(1).map((to, i): Leg => {
    const from = visits[i];
    const a = from.photos.findLast((p) => p.gps)!.gps!, b = to.photos.find((p) => p.gps)!.gps!;
    const h = (Date.parse(b.utc) - Date.parse(a.utc)) / 3.6e6;
    const km = meters(a, b) / 1000, hours = Number.isFinite(h) ? h : null, key = `${from.id}~${to.id}`;
    return { key, from, to, km, hours, mode: trip.modes[key] ?? guessMode(km, hours, !!world && overSea(world, a, b)), chosen: !!trip.modes[key] };
  });
  return { spots, stops: [...stops.values()], visits, legs };
}

/** Zeigt die Routenseite; für einen einzigen Ort gibt es keine Route. */
export const hasRoute = (trip: Pick<Trip, "route">, plan: Pick<TripPlan, "visits">) => trip.route && plan.visits.length > 1;

/** Fotos, die auf der Kapitelseite selbst Platz haben */
export const openerPhotos = (photos: number) => Math.min(2, photos);

/** Zahl der Seiten ohne Umschlagrückseite: Titel, Route, je Besuch die Kapitelseite und, ab drei Fotos, eine Fotoseite */
export const minPages = (visits: { photos: unknown[] }[], route: boolean) => 1 + Number(route) + visits.reduce((n, v) => n + (v.photos.length > 2 ? 2 : 1), 0);

const two = (n: string) => n.padStart(2, "0");
/** „12.–13.05.“, für das Schild auf der Karte */
export function shortRange(photos: Asset[]): string {
  const [, m1, d1] = photos[0].takenAt.slice(0, 10).split("-"), [, m2, d2] = photos.at(-1)!.takenAt.slice(0, 10).split("-");
  return m1 === m2 ? (d1 === d2 ? `${two(d1)}.${m1}.` : `${two(d1)}.–${two(d2)}.${m1}.`) : `${two(d1)}.${m1}.–${two(d2)}.${m2}.`;
}
/** Alle Aufenthalte an einem Ort: „12.–13.05., 15.05.“ */
export const stopDates = (stop: Stop, visits: Visit[]) => [...new Set(visits.filter((v) => v.stop === stop).map((v) => shortRange(v.photos)))].join(", ");

/** Längengrade ohne Sprung an der Datumsgrenze: Geteilt wird an der größten Lücke. */
export function unwrap(lons: number[]): number[] {
  const sorted = [...new Set(lons)].sort((a, b) => a - b);
  if (sorted.length < 2) return lons;
  let cut = -Infinity, gap = sorted[0] + 360 - sorted.at(-1)!;
  for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] > gap) { gap = sorted[i] - sorted[i - 1]; cut = sorted[i]; }
  return lons.map((l) => (l < cut ? l + 360 : l));
}

type XY = { x: number; y: number };
/** Steuerpunkt des Bogens von a nach b. Er biegt sich nach der Fahrtrichtung, Hin- und Rückweg liegen so nebeneinander. */
export function bend(a: XY, b: XY, turn = 0): XY {
  const k = 0.13 + 0.17 * turn;
  return { x: (a.x + b.x) / 2 + (b.y - a.y) * k * 2, y: (a.y + b.y) / 2 - (b.x - a.x) * k * 2 };
}
export const onCurve = (a: XY, c: XY, b: XY, t: number): XY => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y });
/** Wie oft dieselbe Strecke in derselben Richtung schon vorkam, für `bend` */
export function turns(legs: Leg[]): number[] {
  const seen = new Map<string, number>();
  return legs.map((l) => { const k = `${l.from.stop.id}~${l.to.stop.id}`, n = seen.get(k) ?? 0; seen.set(k, n + 1); return n; });
}
