import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { lookAt } from "../imaging/look";
import { markSeries, similar, THUMB, type Look, type Measured } from "./series";
import type { Asset } from "./types";

/** Buntes Motiv aus Flächen und Kanten; `shift` verschiebt es wie ein zweiter Schnappschuss. */
const scene = (seed: number, shift = 0) => {
  const rand = (i: number) => (Math.sin(seed * 97 + i * 13) + 1) / 2;
  const shapes = Array.from({ length: 24 }, (_, i) => `<rect x="${rand(i) * 700 + shift}" y="${rand(i + 40) * 500}" width="${40 + rand(i + 80) * 160}" height="${30 + rand(i + 120) * 120}" fill="hsl(${rand(i + 160) * 360},60%,${25 + rand(i + 200) * 55}%)"/>`).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="hsl(${seed * 67},45%,60%)"/>${shapes}</svg>`);
};
const photo = async (seed: number, shift = 0, blur = 0) => {
  const data = await sharp(scene(seed, shift)).jpeg().toBuffer();
  return lookAt(blur ? await sharp(data).blur(blur).jpeg().toBuffer() : data);
};

const asset = (i: number, second: number, look?: Look, extra: Partial<Asset> = {}): Measured => ({
  id: `00000004-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `${i}.jpg`, mime: "image/jpeg", width: 4000, height: 3000,
  takenAt: new Date(Date.UTC(2026, 6, 1, 10, 0, second)).toISOString(), place: null, description: null, favorite: false, rating: null,
  people: [], tags: [], duplicateId: null, camera: null, faces: [], ...(look ? { look } : {}), ...extra,
});
const kept = (list: Asset[]) => list.filter((a) => a.series?.keep !== false).map((a) => Number(a.id.slice(-2)));

describe("Messung", () => {
  it("erkennt dasselbe Motiv verschoben oder verwackelt und unterscheidet andere", async () => {
    const [a, shifted, blurred, other] = await Promise.all([photo(1), photo(1, 40), photo(1, 0, 4), photo(2)]);
    expect(similar(a, shifted)).toBe(true);
    expect(similar(a, blurred)).toBe(true);
    expect(similar(a, other)).toBe(false);
    expect(blurred.sharp).toBeLessThan(a.sharp * 0.5);
  });
});

/** Messwerte mit frei gewählter Schärfe; gleiches `motif` heißt ähnlich. */
const L = (motif: number, sharp: number, face: number | null = null): Look => ({
  gray: Buffer.from(Array.from({ length: THUMB * THUMB }, (_, i) => Math.floor(128 + 100 * Math.sin((i % THUMB) * motif * 0.9 + Math.floor(i / THUMB) * motif * motif * 0.4)))).toString("base64"),
  colors: Buffer.from(Array.from({ length: 64 }, (_, i) => (i === motif ? 255 : 0))).toString("base64"), sharp, face,
});

describe("Serien", () => {
  it("behält aus einer Serie das schärfste und lässt Einzelbilder in Ruhe", () => {
    const list = markSeries([asset(1, 0, L(1, 40)), asset(2, 3, L(1, 90)), asset(3, 6, L(1, 60)), asset(4, 8, L(2, 10))]);
    expect(kept(list)).toEqual([2, 4]);
    expect(list[3].series).toBeUndefined();
    expect(list.some((a) => "look" in a)).toBe(false);
  });
  it("trennt nach längerer Pause und findet abwechselnde Motive wieder", () => {
    expect(kept(markSeries([asset(1, 0, L(1, 40)), asset(2, 31, L(1, 90))]))).toEqual([1, 2]);
    expect(kept(markSeries([asset(1, 0, L(1, 40)), asset(2, 5, L(2, 50)), asset(3, 10, L(1, 90)), asset(4, 15, L(2, 20))]))).toEqual([2, 3]);
  });
  it("stellt Favoriten und scharfe Gesichter vor die Gesamtschärfe und wählt bei Gleichstand mehr Gesichter", () => {
    expect(kept(markSeries([asset(1, 0, L(1, 40), { favorite: true }), asset(2, 2, L(1, 90))]))).toEqual([1]);
    expect(kept(markSeries([asset(1, 0, L(1, 90, 20)), asset(2, 2, L(1, 50, 70))]))).toEqual([2]);
    const face = { x: 0.1, y: 0.1, w: 0.1, h: 0.1, name: null };
    expect(kept(markSeries([asset(1, 0, L(1, 90), { faces: [face] }), asset(2, 2, L(1, 85), { faces: [face, face] })]))).toEqual([2]);
  });
  it("folgt der Wahl von Hand", () => {
    const list = [asset(1, 0, L(1, 40)), asset(2, 3, L(1, 90))];
    expect(kept(markSeries(list, { [list[0].id]: true, [list[1].id]: false }))).toEqual([1]);
    expect(kept(markSeries(list, { [list[0].id]: true }))).toEqual([1, 2]);
  });
  it("nutzt ohne Messwerte nur die Duplikatgruppen aus Immich", () => {
    const list = markSeries([asset(1, 0), asset(2, 1), asset(3, 500, undefined, { duplicateId: "d" }), asset(4, 900, undefined, { duplicateId: "d", favorite: true })]);
    expect(kept(list)).toEqual([1, 2, 4]);
  });
});
