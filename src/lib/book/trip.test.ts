import { describe, expect, it } from "vitest";
import type { Asset } from "./types";
import { findSpots, guessMode, hasRoute, linkSpots, meters, minPages, planTrip, shortRange, stopDates, suggestPlaces, unlinkSpots, unwrap, type Place } from "./trip";

type At = [lat: number, lon: number] | null;
const HUSUM: At = [54.477, 9.051], NEAR: At = [54.478, 9.052], BEACH: At = [54.51, 9.0], SKAGEN: At = [57.72, 10.58];
/** Ortszeit gleich UTC, sofern `utc` nichts anderes sagt */
const photo = (i: number, takenAt: string, at: At, place: string | null = null, utc = takenAt): Asset => ({
  id: `00000003-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `${i}.jpg`, mime: "image/jpeg", width: 4000, height: 3000, takenAt, place, description: null,
  favorite: false, rating: null, people: [], tags: [], duplicateId: null, camera: null, ...(at ? { gps: { lat: at[0], lon: at[1], utc } } : {}),
});
const place = (id: string, at: [number, number], radius: number, name = id): Place => ({ id, name, lat: at[0], lon: at[1], radius, links: [] });
const day = (d: number, h: number) => `2026-05-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00.000Z`;

describe("Fotospots", () => {
  it("fasst nahe Fotos zusammen und gibt Fotos ohne Ort dem zeitlich nächsten", () => {
    const list = [photo(1, day(12, 8), null), photo(2, day(12, 9), HUSUM), photo(3, day(12, 10), NEAR), photo(4, day(12, 11), null), photo(5, day(12, 20), SKAGEN), photo(6, day(12, 21), null)];
    const spots = findSpots(list);
    expect(spots.map((s) => s.photos.map((p) => p.name))).toEqual([["1.jpg", "2.jpg", "3.jpg", "4.jpg"], ["5.jpg", "6.jpg"]]);
    expect(spots[0].id).toBe(list[0].id);
  });
  it("liefert ohne Koordinaten keine Reise", () => {
    expect(planTrip([photo(1, day(1, 1), null)], { places: [], modes: {} })).toEqual({ spots: [], stops: [], visits: [], legs: [] });
  });
  it("schlägt Sammelspots mit Ortsnamen vor, die alle Spots abdecken", () => {
    const list = [photo(1, day(12, 8), HUSUM, "Husum, Deutschland"), photo(2, day(12, 9), BEACH, "Husum, Deutschland"), photo(3, day(13, 9), SKAGEN, "Skagen, Dänemark")];
    const spots = findSpots(list), places = suggestPlaces(spots);
    expect(places.map((p) => p.name)).toEqual(["Husum", "Skagen"]);
    expect(spots.every((s) => places.some((p) => meters(p, s) <= p.radius))).toBe(true);
  });
});

describe("Besuche und Strecken", () => {
  const list = [photo(1, day(12, 9), HUSUM), photo(2, day(13, 9), HUSUM), photo(3, day(14, 9), SKAGEN), photo(4, day(15, 9), NEAR)];
  it("macht aus einer Rückkehr ein eigenes Kapitel", () => {
    const plan = planTrip(list, { places: [place("h", [54.477, 9.051], 1000, "Husum")], modes: {} });
    expect(plan.visits.map((v) => [v.stop.name, v.photos.length])).toEqual([["Husum", 2], ["", 1], ["Husum", 1]]);
    expect(plan.stops).toHaveLength(2);
    expect(stopDates(plan.stops[0], plan.visits)).toBe("12.–13.05., 15.05.");
    expect(plan.legs).toHaveLength(2);
    expect(plan.legs[0].km).toBeGreaterThan(300);
    const chosen = planTrip(list, { places: [], modes: { [plan.legs[0].key]: "ship" } });
    expect(chosen.legs.map((l) => l.chosen)).toEqual([true, false]);
    expect(chosen.legs[0].mode).toBe("ship");
  });
  it("gibt bei Überschneidung dem vorderen Sammelspot recht und ändert sich mit dem Radius", () => {
    const small = place("klein", [54.51, 9.0], 500), large = place("groß", [54.477, 9.051], 10_000);
    const photos = [photo(1, day(12, 9), HUSUM), photo(2, day(12, 12), BEACH)];
    expect(planTrip(photos, { places: [small, large], modes: {} }).visits.map((v) => v.stop.id)).toEqual(["groß", "klein"]);
    expect(planTrip(photos, { places: [large, small], modes: {} }).visits.map((v) => v.stop.id)).toEqual(["groß"]);
    expect(planTrip(photos, { places: [{ ...large, radius: 300 }], modes: {} }).visits).toHaveLength(2);
  });
  it("verknüpft einzelne Spots gegen jeden Radius und löst sie wieder", () => {
    // B liegt zwischen A und C und soll eigenständig bleiben: Ein größerer Radius um A nähme B mit.
    const a = place("a", [54, 9], 500), b = place("b", [54.02, 9], 500), c = place("c", [54.04, 9], 500);
    const photos = [photo(1, day(1, 9), [54, 9]), photo(2, day(2, 9), [54.02, 9]), photo(3, day(3, 9), [54.04, 9])];
    const names = (places: Place[]) => planTrip(photos, { places, modes: {} }).visits.map((v) => v.stop.id);
    const linked = linkSpots([c, b, a], a, [{ lat: 54.04, lon: 9 }]);
    expect(names(linked)).toEqual(["a", "b", "a"]);
    expect(names([{ ...c, radius: 100_000 }, ...linked.filter((p) => p.id !== "c")])).toEqual(["c", "a"]);
    expect(names(unlinkSpots(linked, [{ lat: 54.04, lon: 9 }]))).toEqual(["a", "b", "c"]);
    expect(linkSpots(linked, b, [{ lat: 54.04, lon: 9 }]).map((p) => [p.id, p.links.length])).toEqual([["b", 1], ["a", 0], ["c", 0]]);
  });
  it("rechnet Mindestseiten und zeigt die Route erst ab zwei Besuchen", () => {
    expect(minPages([{ photos: [1] }, { photos: [1, 2] }, { photos: [1, 2, 3] }], true)).toBe(6);
    expect(hasRoute({ route: true }, planTrip(list.slice(0, 2), { places: [], modes: {} }))).toBe(false);
  });
  it("schreibt Zeiträume kurz", () => {
    expect(shortRange([photo(1, "2026-05-31T08:00:00Z", null), photo(2, "2026-06-02T08:00:00Z", null)])).toBe("31.05.–02.06.");
  });
});

describe("Verkehrsmittel schätzen", () => {
  it.each([
    [0.4, 0.1, "foot"], [3, 0.8, "foot"], [12, 0.8, "bike"], [60, 1, "car"], [300, 2.2, "train"], [900, 3, "plane"], [6000, 11, "plane"], [40, 14, "car"], [1.5, 12, "foot"], [200, null, "car"],
  ] as const)("%s km in %s h: %s", (km, hours, mode) => expect(guessMode(km, hours)).toBe(mode));
  it("rechnet Flüge über Zeitzonen in UTC", () => {
    // Abflug 10 Uhr in Frankfurt, Ankunft 12:30 Uhr Ortszeit in New York: 8,5 Stunden, nicht 2,5.
    const plan = planTrip([photo(1, "2026-05-12T10:00:00Z", [50.03, 8.57], null, "2026-05-12T08:00:00Z"), photo(2, "2026-05-12T12:30:00Z", [40.64, -73.78], null, "2026-05-12T16:30:00Z")], { places: [], modes: {} });
    expect(plan.legs[0].hours).toBe(8.5);
    expect(plan.legs[0].mode).toBe("plane");
  });
  it("teilt Längengrade nicht an der Datumsgrenze", () => {
    expect(unwrap([179, -179, 178])).toEqual([179, 181, 178]);
    expect(unwrap([9, 10])).toEqual([9, 10]);
  });
});
