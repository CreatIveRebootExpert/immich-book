import { bleedRect, coverPages, mmToPt, pagePrint, rescalePage, rescaleStyle } from "./geometry";
import { emptyPage } from "./presets";
import { TEXT_DEFAULTS } from "./schema";
import type { Background, BookStyle, Page, PrintSettings, TextElement } from "./types";

/*
 * Bücher mit eigenem Umschlag: Seite 0 ist der Titel (U1), Seite 1 die Rückseite (U4), ab Seite 2 beginnt der Innenteil.
 * So liegt jede Seite weiter auf derselben Seite des Falzes wie in einem Buch ohne Umschlag.
 */

/** Bezeichnung für Menschen: Der Umschlag zählt nicht mit, die erste Innenseite ist Seite 1. */
export function pageLabel(print: PrintSettings, index: number) {
  if (!print.cover) return `Seite ${index + 1}`;
  return index === 0 ? "Titelseite" : index === 1 ? "Rückseite" : `Seite ${index - 1}`;
}
export function spreadLabel(print: PrintSettings, pair: (number | null)[]) {
  const pages = pair.filter((p): p is number => p !== null);
  if (print.cover && pages[0] < 2) return "Umschlag";
  return pages.map((p) => p + 1 - coverPages(print)).join("–");
}

/** Der Rücken folgt der Farbe der Titelseite, solange keine eigene gewählt ist. */
export const spineColor = (print: PrintSettings, front: Background, style: BookStyle) => print.cover?.spineColor ?? (front.type === "color" ? front.color : style.colors.paper);

/** Rückentext, von unten nach oben zu lesen; Koordinaten ab der linken Rückenkante */
export function spineText(print: PrintSettings, style: BookStyle): TextElement | null {
  const c = print.cover;
  if (!c?.spineText.trim() || c.spine <= 0) return null;
  const { font, bold, italic, color } = style.roles.title;
  const w = c.height - 2 * c.gutter;
  const room = Math.max(1, c.spine - 2);
  // Ein Drittel Luft lässt der Bindung Spiel, der Text sitzt sonst schnell auf der Kante.
  const sizePt = Math.min(28, Math.max(4, Math.round(mmToPt(room * 0.66) * 10) / 10));
  return { ...TEXT_DEFAULTS, id: "spine-text", type: "text", x: c.spine / 2 - w / 2, y: c.height / 2 - room / 2, w, h: room, rotation: -90, text: c.spineText.trim(), font, bold, italic, sizePt, color: style.colors[color], align: "center", valign: "middle", lineHeight: 1 };
}

/** Stellt Seiten auf neue Druckvorgaben um: skaliert Inhalte, legt den Umschlag an oder löst ihn auf und füllt fehlende Seiten auf. */
export function reformat(book: { pages: Page[]; style: BookStyle; print: PrintSettings }, to: PrintSettings, makeId: () => string): { pages: Page[]; style: BookStyle; print: PrintSettings } {
  const from = book.print;
  const blank = () => emptyPage(makeId());
  const isBlank = (p: Page) => !p.elements.length && !p.locked && p.background.type === "color";
  // Jede Seite bringt ihr altes Maß mit, denn beim Wechsel tauschen Umschlag und Innenteil die Plätze.
  let list = book.pages.map((page, i) => ({ page, from: pagePrint(from, i) }));
  const fresh = () => ({ page: blank(), from: null as PrintSettings | null });
  let next: { page: Page; from: PrintSettings | null }[] = list;
  if (to.cover && !from.cover) {
    // Erste und letzte Seite werden zum Umschlag. Je eine Leerseite vorn und hinten hält die Doppelseiten zusammen.
    const even = list.length % 2 === 0;
    const [front, ...rest] = list;
    const back = even ? rest.pop()! : null;
    next = [front, back ?? fresh(), ...(rest.length ? [fresh(), ...rest, fresh()] : [])];
  } else if (!to.cover && from.cover) {
    const [front, back, ...inside] = list;
    list = inside;
    const trim = inside.length > 2 && isBlank(inside[0].page) && isBlank(inside[inside.length - 1].page);
    next = trim ? [front, ...inside.slice(1, -1), back] : [front, fresh(), ...inside, fresh(), back];
  }
  const c = coverPages(to);
  while (next.length < c + 2 || (next.length - c) % to.pageMultiple) next.push(fresh());
  const pages = next.map((x, i) => (x.from ? rescalePage(x.page, x.from, pagePrint(to, i)) : x.page));
  return { pages, style: rescaleStyle(book.style, from, to), print: to };
}

/** Lage des ganzen Umschlags im Koordinatensystem der Titelseite */
export function wholeCover(print: PrintSettings) {
  const p = pagePrint(print, 0);
  const b = bleedRect(p);
  const back = p.width + (print.cover?.spine ?? 0);
  return { x: b.x - back, y: b.y, w: b.w + back, h: b.h };
}
