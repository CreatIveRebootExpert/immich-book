import { create } from "fontkit";
import type { Metrics } from "../render/text";
import { syllables } from "./hyphenation";

const FEATURES = { liga: false, clig: false, dlig: false };

/** Misst Text mit denselben Schriftdateien im Browser und auf dem Server, damit Umbrüche identisch sind. */
export function metricsFrom(files: Uint8Array[]): Metrics {
  const fonts = files.map((data) => {
    const font = create(data as Buffer);
    if (!("layout" in font)) throw new Error("Schriftsammlungen werden nicht unterstützt.");
    return font;
  });
  const [main] = fonts;
  const cache = new Map<string, number>();
  const pick = (cp: number) => fonts.find((x) => x.hasGlyphForCodePoint(cp)) ?? main;
  return {
    syllables,
    ascent: main.ascent / main.unitsPerEm,
    descent: Math.abs(main.descent) / main.unitsPerEm,
    missing: (text) => [...new Set(text.normalize("NFC"))].filter((ch) => !/[\s\p{C}\p{M}]/u.test(ch) && !fonts.some((x) => x.hasGlyphForCodePoint(ch.codePointAt(0)!))),
    width(text) {
      const hit = cache.get(text);
      if (hit !== undefined) return hit;
      let total = 0;
      let run = "";
      let current = main;
      const flush = () => {
        if (run) total += current.layout(run, FEATURES).advanceWidth / current.unitsPerEm;
        run = "";
      };
      for (const ch of text) {
        const font = pick(ch.codePointAt(0)!);
        if (font !== current) {
          flush();
          current = font;
        }
        run += ch;
      }
      flush();
      if (cache.size > 5000) cache.clear();
      cache.set(text, total);
      return total;
    },
  };
}
