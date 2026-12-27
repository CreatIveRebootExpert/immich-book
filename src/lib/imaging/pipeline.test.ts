import { describe, expect, it } from "vitest";
import sharp from "sharp";
import type { Effects } from "../book/types";
import { renderImage } from "./pipeline";

const scene = (w: number) => {
  const h = (w * 2) / 3;
  return sharp(Buffer.from(`<svg width="${w}" height="${h}" viewBox="0 0 600 400"><defs><linearGradient id="g"><stop offset="0" stop-color="#2a6f9e"/><stop offset="1" stop-color="#f0c070"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)"/><circle cx="220" cy="190" r="110" fill="#a33"/><rect x="380" y="90" width="120" height="210" fill="#273"/></svg>`)).jpeg({ quality: 98 }).toBuffer();
};
const small = async (b: Buffer) => sharp(b).resize(300, 200, { fit: "fill" }).removeAlpha().raw().toBuffer();
const diff = (a: Buffer, b: Buffer) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

describe("Bildpipeline", () => {
  it.each<[string, Partial<Effects>]>([["ohne", {}], ["Unschärfe", { blur: 0.5 }], ["Kontur", { outline: 1 }], ["nur Linien", { outline: 1, outlineOnly: true }], ["Schwarzweiß", { grayscale: 1 }], ["Sepia mit Kontrast", { sepia: 1, contrast: 0.3 }], ["Schärfe", { sharpen: 0.6 }]])(
    "%s sieht klein und in Druckauflösung gleich aus", async (_n, effects) => {
      const source = await scene(3600);
      const [preview, print] = await Promise.all([renderImage(source, { effects, maxEdge: 900 }), renderImage(source, { effects, quality: 95 })]);
      expect(print.width).toBe(3600);
      expect(diff(await small(preview.data), await small(print.data))).toBeLessThan(4);
    });
  it("verändert das Bild tatsächlich", async () => {
    const s = await scene(900);
    const plain = await small((await renderImage(s, { effects: {} })).data);
    for (const e of [{ blur: 0.5 }, { outline: 1, outlineOnly: true }, { grayscale: 1 }, { sepia: 1 }, { brightness: 0.4 }, { contrast: 0.5 }, { saturation: -0.6 }]) expect(diff(plain, await small((await renderImage(s, { effects: e })).data))).toBeGreaterThan(1.5);
  });
  it("schneidet nach Anteilen zu und dreht nach EXIF", async () => {
    const turned = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#456" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await renderImage(turned, { effects: {} })).toMatchObject({ width: 100, height: 200 });
    expect(await renderImage(turned, { effects: {}, region: { x: 0.5, y: 0.25, w: 0.5, h: 0.5 } })).toMatchObject({ width: 50, height: 100 });
  });
  it.each([700, 1440, 3000])("nachzeichnen lässt weiche Verläufe bei %i px unberührt", async (w) => {
    const sky = await sharp(Buffer.from(`<svg width="${w}" height="${w}"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#d8b860"/><stop offset="1" stop-color="#e8e8b8"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`)).png().toBuffer();
    const lines = await sharp((await renderImage(sky, { effects: { outline: 1, outlineOnly: true } })).data).stats();
    expect(lines.channels[0].mean).toBeGreaterThan(253);
  });
  it("verarbeitet Graustufenbilder", async () => {
    const g = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#777" } }).greyscale().toColourspace("b-w").png().toBuffer();
    expect((await renderImage(g, { effects: { sepia: 1 } })).width).toBe(60);
  });
});
