import { pictureRect } from "./geometry";
import { TEXT_DEFAULTS } from "./schema";
import type { Element, PhotoElement, TextElement } from "./types";

/** Bildunterschrift eines Sofortbilds als gewöhnlicher Text im unteren Papierstreifen */
export function captionText(el: PhotoElement): TextElement | null {
  if (!el.polaroid || !el.caption?.text.trim()) return null;
  const p = pictureRect(el);
  const y = p.y + p.h;
  return { ...TEXT_DEFAULTS, id: `${el.id}-caption`, type: "text", x: p.x, y, w: p.w, h: Math.max(1, el.y + el.h - y), align: "center", valign: "middle", lineHeight: 1.1, ...el.caption };
}
/** Alles, was an einem Element gesetzter Text ist: für Schriften, Druckprüfung und verborgene Namen */
export const textsOf = (el: Element): TextElement[] => (el.type === "text" ? [el] : el.type === "photo" ? [captionText(el)].filter((t) => t !== null) : []);
/** Wendet `fn` auf jeden sichtbaren Wortlaut des Elements an. */
export const mapTexts = (el: Element, fn: (text: string) => string): Element =>
  el.type === "text" ? { ...el, text: fn(el.text) } : el.type === "photo" && el.caption ? { ...el, caption: { ...el.caption, text: fn(el.caption.text) } } : el;
