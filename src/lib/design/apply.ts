import { PALETTE, TEXT_DEFAULTS, type Frame } from "../book/schema";
import type { Rect } from "../book/geometry";
import { captionText } from "../book/parts";
import type { Background, BookStyle, Element, Page, TextElement, TextRole } from "../book/types";
import { FALLBACK, layoutText, type GetMetrics } from "../render/text";
import { legible, luminance } from "./color";
import { frameColors } from "./frames";
import { landColors, LANDS } from "./landscape";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Was eine Rolle an einem Text festlegt, mit aufgelöster Farbe */
export const roleProps = (style: BookStyle, role: TextRole) => { const { color, ...rest } = style.roles[role]; return { ...rest, color: style.colors[color] }; };

export const roleText = (id: string, style: BookStyle, role: TextRole, r: Rect, text: string, more: Partial<TextElement> = {}): TextElement => ({
  ...TEXT_DEFAULTS, id, type: "text", x: r2(r.x), y: r2(r.y), w: r2(r.w), h: r2(r.h), text, ...roleProps(style, role), role, ...more,
});

/** Bei dunklen Stilen sind die Schriftfarben hell; auf weißem Fotopapier dient dann die Papierfarbe des Stils als Tinte. */
const onPaper = (color: string, style: BookStyle) => (luminance(color) <= 0.35 ? color : luminance(style.colors.paper) < 0.35 ? style.colors.paper : "#333333");
export const captionStyle = (style: BookStyle) => { const r = roleProps(style, "caption"); return { font: r.font, sizePt: r.sizePt, color: onPaper(r.color, style) }; };

/** Gibt Texten aus den Seitenvorlagen die Schrift ihrer Rolle; Lage und Größe hat der Solver bestimmt. */
export const styleTexts = (elements: Element[], style: BookStyle, bg: Background, font?: string): Element[] => elements.map((el) => {
  if (el.type !== "text" || !el.role) return el;
  const r = roleProps(style, el.role);
  return { ...el, color: legible(r.color, bg), ...(font ? { font } : { font: r.font, bold: r.bold, italic: r.italic, letterSpacing: r.letterSpacing }) };
});

/** Verkleinert die Schrift, bis der Text in seinen Rahmen passt, höchstens auf 7 pt. */
export function fitText(el: TextElement, metrics: GetMetrics): TextElement {
  const m = metrics(el.font, el.bold, el.italic) ?? FALLBACK;
  let sizePt = el.sizePt;
  while (sizePt > 7 && layoutText({ ...el, sizePt }, m).overflow) sizePt = Math.max(7, sizePt - 0.5);
  return { ...el, sizePt };
}

/**
 * Überträgt einen neuen Stil auf vorhandene Seiten. Geändert wird nur, was noch dem alten Stil entspricht;
 * von Hand gewählte Schriften und Farben bleiben. Gesperrte Seiten bleiben unberührt.
 */
export function restyle(pages: Page[], from: BookStyle, to: BookStyle, metrics: GetMetrics): Page[] {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const lands = landColors(from);
  const color = (c: string) => { const k = PALETTE.find((x) => same(from.colors[x], c)); if (k) return to.colors[k]; const l = LANDS.find((x) => same(lands[x], c)); return l ? landColors(to)[l] : c; };
  // Weiße Schrift auf einem Foto soll weiß bleiben, auch wenn das Papier weiß war.
  const ink = (c: string) => (same(c, from.colors.paper) ? c : color(c));
  const text = (el: TextElement): TextElement => {
    if (!el.role) return { ...el, color: ink(el.color) };
    const a = roleProps(from, el.role), b = roleProps(to, el.role);
    const next = { ...el, color: same(el.color, a.color) ? b.color : ink(el.color) };
    for (const k of ["bold", "italic", "hyphenate"] as const) if (el[k] === a[k]) next[k] = b[k];
    for (const k of ["lineHeight", "letterSpacing", "paragraphSpacing"] as const) if (el[k] === a[k]) next[k] = b[k];
    if (el.font === a.font) {
      next.font = b.font;
      // Schriften wirken bei gleicher Punktzahl verschieden groß, daher zählt das Verhältnis der Rollen.
      next.sizePt = Math.min(400, Math.max(4, Math.round(el.sizePt * (b.sizePt / a.sizePt) * 2) / 2));
    }
    return JSON.stringify(next) === JSON.stringify(el) ? el : fitText(next, metrics);
  };
  // Die Art des Rahmens bleibt: Eine andere hätte andere Ränder, und Karte oder Ausschnitt passten nicht mehr hinein.
  const framed = (f: Frame | null): Frame | null => {
    if (!f) return f;
    const a = frameColors(from, f.kind), b = frameColors(to, f.kind);
    return { ...f, color: same(f.color, a.color) ? b.color : color(f.color), paper: same(f.paper, a.paper) ? b.paper : color(f.paper) };
  };
  const change = (el: Element): Element => {
    switch (el.type) {
      case "text": return text(el);
      case "ornament": return { ...el, color: color(el.color), ornament: !el.art && el.ornament === from.ornament ? to.ornament : el.ornament };
      case "shape": return { ...el, stroke: color(el.stroke), fill: el.fill && color(el.fill), frame: framed(el.frame) };
      case "photo": {
        if (!el.caption) return el.frame ? { ...el, frame: framed(el.frame) } : el;
        const a = captionStyle(from), b = captionStyle(to);
        const caption = { ...el.caption, color: same(el.caption.color, a.color) ? b.color : el.caption.color };
        if (caption.font === a.font) { caption.font = b.font; caption.sizePt = Math.min(400, Math.max(4, Math.round(caption.sizePt * (b.sizePt / a.sizePt) * 2) / 2)); }
        const box = captionText({ ...el, caption });
        return { ...el, frame: framed(el.frame), caption: box ? { ...caption, sizePt: fitText(box, metrics).sizePt } : caption };
      }
    }
  };
  return pages.map((p) => {
    if (p.locked) return p;
    const background = p.background.type === "color" && same(p.background.color, from.colors.paper) ? { ...p.background, color: to.colors.paper } : p.background;
    return { ...p, background, elements: p.elements.map(change) };
  });
}
/** Alle Schriften eines Stils, um ihre Maße vor dem Umbruch zu laden */
export const styleFonts = (style: BookStyle) => Object.values(style.roles).map(({ font, bold, italic }) => ({ font, bold, italic }));
