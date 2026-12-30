import { describe, expect, it } from "vitest";
import { guessMode } from "../book/trip";
import { drawMap } from "./draw";
import { serverWorld } from "./server";
import { landmass, overSea } from "./world";

const world = await serverWorld();
const P = {
  mahe: [-4.62, 55.45], praslin: [-4.33, 55.73], laDigue: [-4.36, 55.83], frankfurt: [50.05, 8.57], dubai: [25.25, 55.36], husum: [54.477, 9.051], skagen: [57.72, 10.58], oslo: [59.91, 10.75],
  kopenhagen: [55.68, 12.57], london: [51.5, -0.12], nizza: [43.7, 7.26], ajaccio: [41.92, 8.74], palma: [39.57, 2.65], valencia: [39.47, -0.37], kapstadt: [-33.92, 18.42], westerland: [54.9, 8.3], tokio: [35.68, 139.7], sapporo: [43.06, 141.35], nordsee: [55.5, 5], tromso: [69.65, 18.95], gardasee: [45.6, 10.6], venedig: [45.43, 12.33],
} as const;
const at = (n: keyof typeof P) => ({ lat: P[n][0], lon: P[n][1] });

describe("Landmassen", () => {
  it.each([["mahe", "praslin"], ["praslin", "laDigue"], ["dubai", "mahe"], ["nizza", "ajaccio"], ["palma", "valencia"], ["husum", "nordsee"], ["nordsee", "nordsee"]] as const)("%s–%s geht nur übers Meer", (a, b) => expect(overSea(world, at(a), at(b))).toBe(true));
  it.each([["frankfurt", "dubai"], ["husum", "skagen"], ["skagen", "oslo"], ["frankfurt", "kopenhagen"], ["london", "frankfurt"], ["frankfurt", "kapstadt"], ["husum", "westerland"], ["tokio", "sapporo"], ["oslo", "tromso"], ["gardasee", "venedig"]] as const)("%s–%s geht auch über Land, Brücke oder Tunnel", (a, b) => expect(overSea(world, at(a), at(b))).toBe(false));
  it("kennt Orte auf See", () => expect(landmass(world, at("nordsee"))).toBeNull());
});

describe("Schiff oder Flugzeug", () => {
  it.each([[45, 1.5, "ship"], [45, 0.4, "plane"], [45, 14, "ship"], [45, null, "ship"], [230, 2, "plane"], [230, 6, "ship"], [3300, 12, "plane"], [1, 0.2, "foot"]] as const)("%s km übers Meer in %s h: %s", (km, h, mode) => expect(guessMode(km, h, true)).toBe(mode));
});

describe("Kartenausschnitt", () => {
  const view = (lon: [number, number], lat: [number, number], keep: { lat: number; lon: number }[]) => ({ area: { x: 0, y: 0, w: 200, h: 200 }, k: 1, lon, lat, keep, at: (x: number, y: number): [number, number] => [((x - lon[0]) / (lon[1] - lon[0])) * 200, ((lat[1] - y) / (lat[1] - lat[0])) * 200], back: (x: number, y: number) => ({ lon: lon[0] + (x / 200) * (lon[1] - lon[0]), lat: lat[1] - (y / 200) * (lat[1] - lat[0]) }) });
  it("bleibt unter der Grenze und im Rahmen, auch für die ganze Welt", () => {
    for (const v of [view([-180, 180], [-80, 80], [at("mahe")]), view([-10, 60], [-10, 60], [at("mahe"), at("frankfurt")]), view([170, 200], [-30, 0], [])]) for (const limit of [45_000, 6_000]) {
      const d = drawMap(world, v, limit);
      for (const p of Object.values(d)) expect(p.length).toBeLessThanOrEqual(limit);
      expect(d.land).toMatch(/^M[\d.]+ [\d.]+l/);
    }
  });
  it("behält kleine Inseln, auf denen ein Sammelspot liegt", () => {
    const rings = (keep: { lat: number; lon: number }[]) => drawMap(world, view([-10, 80], [-30, 60], keep), 45_000).land.split("M").length;
    expect(rings([at("mahe")])).toBeGreaterThan(rings([]));
  });
});
