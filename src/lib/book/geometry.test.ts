import { describe, expect, it } from "vitest";
import { bounds, cropRect, effectiveDpi, mmToPt, rescalePage, safeRect, spreads } from "./geometry";
import { DEFAULT_PRINT, WHITE } from "./presets";
import { NO_EFFECTS, printSchema } from "./schema";
import type { Element } from "./types";

const photo = (o: object): Element => ({ id: "a", type: "photo", x: 0, y: 0, w: 10, h: 10, rotation: 0, opacity: 1, assetId: null, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: NO_EFFECTS, radius: 0, border: { width: 0, color: "#ffffff" }, ...o });

describe("Geometrie", () => {
  it("rechnet Einheiten um", () => expect(mmToPt(25.4)).toBeCloseTo(72, 10));
  it("bildet Doppelseiten", () => expect(spreads(4)).toEqual([[null, 0], [1, 2], [3, null]]));
  it("legt die Falzzone an die Bundseite", () => {
    expect(safeRect(DEFAULT_PRINT, "right")).toEqual({ x: 12, y: 8, w: 190, h: 194 });
    expect(safeRect(DEFAULT_PRINT, "left")).toEqual({ x: 8, y: 8, w: 190, h: 194 });
  });
  it("umschließt gedrehte Elemente", () => {
    const b = bounds({ x: 0, y: 0, w: 20, h: 10, rotation: 90 });
    expect([b.x, b.y, b.w, b.h].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([5, -5, 10, 20]);
  });
  it("füllt den Rahmen ohne Verzerrung", () => {
    const a = { width: 6000, height: 4000 };
    const c = cropRect(a, { w: 50, h: 50 }, { cx: 0, cy: 0.5, zoom: 1 });
    expect(c).toEqual({ x: 0, y: 0, w: 2 / 3, h: 1 });
    expect((c.w * a.width) / (c.h * a.height)).toBeCloseTo(1);
    expect(effectiveDpi(a, { w: 50.8, h: 50.8, crop: { cx: 0.5, cy: 0.5, zoom: 2 } })).toBeCloseTo(1000);
  });
  it("erhält beim Formatwechsel Inhalte und randlose Fotos", () => {
    const to = { ...DEFAULT_PRINT, width: 420, height: 420 };
    const page = rescalePage({ id: "p", background: WHITE, locked: false, elements: [photo({ x: -3, y: -3, w: 216, h: 216 }), photo({ id: "b", x: 10, y: 20, w: 30, h: 40 })] }, DEFAULT_PRINT, to);
    expect(page.elements[0]).toMatchObject({ x: -3, y: -3, w: 426, h: 426 });
    expect(page.elements[1]).toMatchObject({ x: 20, y: 40, w: 60, h: 80 });
  });
});

describe("Druckvorgaben", () => {
  it.each([[{ bleed: -1 }, /negativ/], [{ width: 10 }, /50 mm breit/], [{ safe: 50, width: 100, height: 100 }, /weniger als 20 mm/], [{ minDpi: 400 }, /Warnschwelle/]])("begründet die Ablehnung von %o", (o, text) => {
    const r = printSchema.safeParse({ ...DEFAULT_PRINT, ...o });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message).join()).toMatch(text);
  });
});
