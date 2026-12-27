import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TextElement } from "../book/types";
import { fontFiles, FONTS } from "../fonts/catalog";
import { metricsFrom } from "../fonts/metrics";
import { h, toSvgString } from "./nodes";
import { layoutText } from "./text";

const load = (family: string) => metricsFrom(fontFiles(family, false, false)!.map((f) => readFileSync(`public${f.path}`)));
const el = (o: Partial<TextElement>): TextElement => ({ id: "t", type: "text", x: 0, y: 0, w: 60, h: 40, rotation: 0, opacity: 1, text: "", font: "Lora", bold: false, italic: false, sizePt: 12, color: "#000000", align: "left", valign: "top", lineHeight: 1.3, letterSpacing: 0, ...o });

describe("Schriften", () => {
  it("bringt mindestens 15 Schriften mit Umlauten, ß und Akzenten mit", () => {
    expect(FONTS.length).toBeGreaterThanOrEqual(15);
    for (const f of FONTS) {
      const m = load(f.family);
      for (const ch of "ÄÖÜäöüß€éŁş") expect(m.width(ch), `${f.family} ${ch}`).toBeGreaterThan(0);
    }
  });
});
describe("Textumbruch", () => {
  const m = load("Lora");
  it("bleibt in der Rahmenbreite und verliert keine Wörter", () => {
    const text = "Donaudampfschifffahrtsgesellschaft und viele süße Grüße aus dem Urlaub an der Küste";
    const l = layoutText(el({ text, w: 45 }), m);
    for (const x of l.lines) expect(x.width).toBeLessThanOrEqual(45.01);
    expect(l.lines.map((x) => x.text).join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });
  it("erhält Leerzeilen und meldet Überlauf", () => {
    expect(layoutText(el({ text: "a\n\nb" }), m).lines).toHaveLength(3);
    expect(layoutText(el({ text: "a\n".repeat(30) }), m).overflow).toBe(true);
  });
  it("richtet rechts bündig aus", () => {
    const [l] = layoutText(el({ text: "Hallo", align: "right" }), m).lines;
    expect(l.x + l.width).toBeCloseTo(60);
  });
});
it("maskiert Text im SVG", () => expect(toSvgString(h("text", { a: '"<' }, "<b>&"))).toBe('<text a="&quot;&lt;">&lt;b&gt;&amp;</text>'));
