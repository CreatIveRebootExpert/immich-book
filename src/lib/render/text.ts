import { ptToMm } from "../book/geometry";
import type { TextElement } from "../book/types";

/** Breite und Oberlänge in Geviert (1 = Schriftgröße), geliefert von fontkit im Browser und auf dem Server */
export type Metrics = { width(text: string): number; ascent: number; descent: number; /** Zeichen, für die die Schrift keine Form hat */ missing?(text: string): string[]; /** Trennstellen eines Worts */ syllables?(word: string): string[] };
export type GetMetrics = (font: string, bold: boolean, italic: boolean) => Metrics | null;

/** Notbehelf, bis eine Schrift geladen ist */
export const FALLBACK: Metrics = { width: (t) => t.length * 0.5, ascent: 0.95, descent: 0.25 };

export type TextLayout = { lines: { text: string; x: number; y: number; width: number }[]; height: number; overflow: boolean };

export function layoutText(el: TextElement, metrics: Metrics): TextLayout {
  const size = ptToMm(el.sizePt);
  const measure = (t: string) => (metrics.width(t) + [...t].length * el.letterSpacing) * size;
  const lines: string[] = [];
  const paragraphs = el.text.replace(/\r\n?/g, "\n").split("\n");
  /** Erste Zeile jedes Absatzes */
  const starts: number[] = [];
  /** Größter Wortanfang, der samt Trennstrich noch in die Zeile passt */
  const hyphenated = (line: string, word: string): [string, string] | null => {
    if (!el.hyphenate) return null;
    const parts = word.split(/(?<=\p{L}-)(?=\p{L})/u).flatMap((w) => metrics.syllables?.(w) ?? [w]);
    for (let k = parts.length - 1; k > 0; k--) {
      const head = parts.slice(0, k).join("");
      const shown = head.endsWith("-") ? head : `${head}-`;
      if (measure(line + shown) <= el.w + 0.001) return [shown, parts.slice(k).join("")];
    }
    return null;
  };
  for (const paragraph of paragraphs) {
    starts.push(lines.length);
    let line = "";
    for (const token of paragraph.match(/\S+|\s+/g) ?? []) {
      if (measure((line + token).trimEnd()) <= el.w + 0.001) {
        line += token;
        continue;
      }
      let rest = token;
      const cut = /^\s/.test(token) ? null : hyphenated(line, token);
      if (cut) { lines.push(line + cut[0]); rest = cut[1]; }
      else if (line.trim()) lines.push(line.trimEnd());
      line = /^\s/.test(token) ? "" : rest;
      for (let more = measure(line) > el.w ? hyphenated("", line) : null; more; more = measure(line) > el.w ? hyphenated("", line) : null) { lines.push(more[0]); line = more[1]; }
      // Ein einzelnes Wort, das breiter als der Rahmen ist, wird hart getrennt.
      while (measure(line) > el.w && [...line].length > 1) {
        const chars = [...line];
        let k = chars.length - 1;
        while (k > 1 && measure(chars.slice(0, k).join("")) > el.w) k--;
        lines.push(chars.slice(0, k).join(""));
        line = chars.slice(k).join("");
      }
    }
    lines.push(line.trimEnd());
  }
  const step = size * el.lineHeight;
  const gap = step * el.paragraphSpacing;
  const height = lines.length * step + (paragraphs.length - 1) * gap;
  const top = el.valign === "top" ? 0 : el.valign === "middle" ? (el.h - height) / 2 : el.h - height;
  const baseline = (step - (metrics.ascent + metrics.descent) * size) / 2 + metrics.ascent * size;
  let widest = 0;
  let paragraph = 0;
  const out = lines.map((text, i) => {
    while (starts[paragraph + 1] <= i) paragraph++;
    const width = Math.max(0, measure(text) - (text ? el.letterSpacing * size : 0));
    widest = Math.max(widest, width);
    const x = el.align === "left" ? 0 : el.align === "center" ? (el.w - width) / 2 : el.w - width;
    return { text, x, y: top + baseline + i * step + paragraph * gap, width };
  });
  return { lines: out, height, overflow: height > el.h + 0.05 || widest > el.w + 0.05 };
}
