import { readFileSync } from "node:fs";
import type { User } from "@prisma/client";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HEAD_BYTES, hdrToSrgb, readHdr } from "./hdr";
import { printSource, screenSource } from "./source";

const heic = readFileSync("tests/fixtures/hdr-pq.heic");
const flat = readFileSync("tests/fixtures/hdr-pq-immich.png");
const immich = vi.hoisted(() => ({ head: vi.fn(), view: vi.fn(), best: vi.fn(), original: vi.fn() }));
vi.mock("../immich/for-user", () => ({ immichFor: () => immich }));

/** Mittelpunkte der Felder: Weiß, 18 % Grau, Licht (vierfaches Weiß), Rot, Grün, Blau */
const FIELDS = [[1, 1], [3, 1], [5, 1], [1, 3], [3, 3], [5, 3]];
async function fields(b: Buffer) {
  const { data, info } = await sharp(b).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return FIELDS.map(([x, y]) => { const p = (Math.floor((y * info.height) / 4) * info.width + Math.floor((x * info.width) / 6)) * 3; return [...data.subarray(p, p + 3)]; });
}
const near = (a: number[][], b: number[][], by: number) => a.forEach((f, i) => f.forEach((v, c) => expect(Math.abs(v - b[i][c]), `Feld ${i}, Kanal ${c}: ${a[i]} / ${b[i]}`).toBeLessThanOrEqual(by)));
const patched = (at: string, offset: number, value: number) => { const b = Buffer.from(heic); b.writeUInt16BE(value, b.indexOf(at) + offset); return b; };

describe("HDR-Kennung", () => {
  it("erkennt PQ und HLG am Hauptbild", () => {
    expect(readHdr(heic)).toEqual({ transfer: "pq", primaries: 9, peak: 1000 });
    expect(readHdr(patched("nclx", 6, 18))).toMatchObject({ transfer: "hlg" });
  });
  it("lässt normale Fotos, andere Formate und beschädigte Dateien in Ruhe", async () => {
    expect(readHdr(patched("nclx", 6, 13))).toBeNull();
    expect(readHdr(await sharp(flat).jpeg().toBuffer())).toBeNull();
    expect(readHdr(await sharp(flat).avif().toBuffer())).toBeNull();
    for (let n = 0; n < heic.length; n += 7) expect(() => readHdr(heic.subarray(0, n))).not.toThrow();
  });
  it("beachtet nur Angaben, die zum Hauptbild gehören", () => {
    const other = Buffer.from(heic);
    other[other.indexOf("ipma") + 4 + 8 + 3] = 0x82; // erste Zuordnung zeigt statt auf die Farbe auf die Bildgröße
    expect(readHdr(other)).toBeNull();
  });
});

describe("HDR nach sRGB", () => {
  const user = (id: string) => ({ id: `hdr-${id}-${Date.now()}` }) as User;
  beforeEach(() => {
    vi.resetAllMocks();
    immich.head.mockResolvedValue(heic.subarray(0, HEAD_BYTES));
    immich.view.mockResolvedValue(flat);
    immich.best.mockResolvedValue(flat);
    immich.original.mockResolvedValue(heic);
  });

  it("macht wieder Weiß, Grau und kräftige Farben daraus, am Bildschirm wie im Druck", async () => {
    const u = user("a");
    const print = await fields(await printSource(u, "x"));
    near(print, await fields(await screenSource(u, "x")), 3);
    const [white, grey, light, red, green, blue] = print;
    expect(Math.min(...white)).toBeGreaterThan(205);
    expect(Math.min(...light)).toBeGreaterThan(Math.min(...white));
    for (const v of grey) expect(Math.abs(v - 118)).toBeLessThan(12); // 18 % Grau liegt in sRGB bei 118
    for (const f of [white, grey, light]) expect(Math.max(...f) - Math.min(...f)).toBeLessThan(6);
    expect(red[0]).toBeGreaterThan(red[1] * 2);
    expect(green[1]).toBeGreaterThan(green[0] * 2);
    expect(blue[2]).toBeGreaterThan(blue[0] * 2);
    // Immichs Fassung kann schon umgerechnet sein und darf nie ein zweites Mal verändert werden
    expect(immich.view).not.toHaveBeenCalled();
    expect(immich.best).not.toHaveBeenCalled();
    expect(immich.head).toHaveBeenCalledTimes(1);
    expect(immich.original).toHaveBeenCalledTimes(1);
  });
  it("nimmt ohne lesbares Original und bei Bearbeitung in Immich dessen Fassung unverändert", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    immich.original.mockResolvedValue(heic.subarray(0, 560));
    expect(await printSource(user("b"), "x")).toEqual(flat);
    immich.original.mockResolvedValue(flat);
    expect(await printSource(user("c"), "x")).toEqual(flat);
    expect(immich.best).toHaveBeenCalledTimes(2);
  });
  it("rechnet viele Fotos nacheinander, ein beschädigtes stört die anderen nicht", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const u = user("d");
    immich.original.mockImplementation(async (id: string) => (id === "3" ? heic.subarray(0, 560) : heic));
    const all = await Promise.all(["0", "1", "2", "3", "4", "5", "6"].map((id) => printSource(u, id)));
    expect(all[3]).toEqual(flat);
    for (const i of [1, 2, 4, 5, 6]) expect(all[i]).toEqual(all[0]);
  });
  it("reicht normale Fotos unverändert durch", async () => {
    immich.head.mockResolvedValue(flat);
    const u = user("f");
    expect(await screenSource(u, "x")).toEqual(flat);
    expect(await printSource(u, "x")).toEqual(flat);
    expect(immich.original).not.toHaveBeenCalled();
  });
  it("bleibt über den ganzen Bereich stetig, neutral und ohne Überlauf", async () => {
    for (const [transfer, peak] of [["pq", 203], ["pq", 1000], ["pq", 4000], ["pq", 10_000], ["hlg", 1000]] as const) {
      const ramp = Uint16Array.from({ length: 1024 * 3 }, (_, i) => Math.floor(i / 3));
      const out = hdrToSrgb(ramp, 1024, 1, 1024 * 3, 10, { transfer, primaries: 9, peak });
      for (let i = 0; i < 1024; i++) {
        expect(Math.max(...out.subarray(i * 3, i * 3 + 3)) - Math.min(...out.subarray(i * 3, i * 3 + 3))).toBeLessThanOrEqual(1);
        if (i) expect(out[i * 3 + 1]).toBeGreaterThanOrEqual(out[i * 3 - 2]);
      }
      expect(out[0]).toBe(0);
      expect(out[1023 * 3 + 1]).toBeGreaterThanOrEqual(254);
    }
  });
});
