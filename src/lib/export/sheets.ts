import { bleedRect, guestsOf, pagePrint, pageSide, pitch, spreads, type Rect } from "../book/geometry";
import type { Book } from "../book/types";
import type { GetMetrics } from "../render/text";
import { h, toSvgString, type Node } from "../render/nodes";
import { pageNodes, spineNodes, type RenderContext } from "../render/page";

export type SheetOptions = { layout: "pages" | "spreads"; marks: boolean; /** bei eigenem Umschlag nur diesen oder nur den Innenteil */ part?: "all" | "cover" | "inside"; /** nur den Bogen mit dieser Seite */ only?: number };
/** Ein Druckbogen in mm: media umschließt Schnittmarken, bleed den Beschnitt, trim das Endformat. */
export type Sheet = { media: { w: number; h: number }; trim: Rect; bleed: Rect; svg: string; pages: number[] };

/**
 * Laufen Elemente über den Falz, reicht die linke Seite um diesen Betrag (mm) unter die rechte, und deren Papier beginnt erst dahinter.
 * Sonst mischt die Kantenglättung am Falz Papierfarbe in das durchlaufende Bild.
 */
const SEAM = 0.3;

export function buildSheets(book: Book, o: SheetOptions, metrics: GetMetrics, image: RenderContext["image"]): Sheet[] {
  const cover = !!book.print.cover;
  // Marken stehen außerhalb des Beschnitts, damit nach dem Schneiden nichts davon übrig bleibt.
  const slug = o.marks ? 8 : 0;
  const groups: (number | null)[][] = o.layout === "spreads" ? spreads(book.pages.length, cover) : book.pages.map((_, i) => [i]);
  // Der Umschlag wird immer als ein Bogen gedruckt, nur die Ansicht einer einzelnen Seite zeigt ihn geteilt.
  if (cover && o.layout === "pages" && o.only === undefined) groups.splice(0, 2, [1, 0]);
  if (cover && o.part === "cover") groups.splice(1);
  if (cover && o.part === "inside") groups.splice(0, 1);
  return groups.filter((g) => o.only === undefined || g.includes(o.only)).map((group) => {
    const pages = group.filter((p): p is number => p !== null);
    const print = pagePrint(book.print, pages[0]);
    const b = print.bleed;
    const trimW = pages.length === 2 ? pitch(print) + print.width : print.width;
    const trim = { x: slug + b, y: slug + b, w: trimW, h: print.height };
    const bleed = { x: slug, y: slug, w: trimW + 2 * b, h: print.height + 2 * b };
    const media = { w: bleed.w + 2 * slug, h: bleed.h + 2 * slug };
    const spine = pages.length === 2 ? (print.cover?.spine ?? 0) : 0;
    const seam = !spine && pages.length === 2 && pages.some((i) => book.pages[i].elements.some((e) => e.across !== "no")) ? SEAM : 0;
    const nodes: Node[] = pages.map((i) => {
      const at = trim.x + (pages.length === 2 && pageSide(i) === "right" ? pitch(print) : 0);
      const full = bleedRect(print);
      // Auf Doppelseiten endet jede Seite am Bund, sonst überdeckte ihr Beschnitt den Nachbarn.
      const clip = pages.length === 2 ? { x: pageSide(i) === "right" ? 0 : -b, y: -b, w: print.width + b + (pageSide(i) === "left" ? 2 * seam : 0), h: full.h } : full;
      const id = `sheet-${i}`;
      return h("g", { transform: `translate(${at} ${trim.y})` }, [
        h("defs", {}, [h("clipPath", { id }, [h("rect", { x: clip.x, y: clip.y, width: clip.w, height: clip.h })])]),
        h("g", { "clip-path": `url(#${id})` }, pageNodes(book.pages[i], { print, assets: book.assets, image, metrics, scope: `p${i}`, paperInset: pageSide(i) === "right" ? seam : 0 }, guestsOf(book.pages, i, book.print))),
      ]);
    });
    if (spine) nodes.unshift(h("g", { transform: `translate(${trim.x + print.width} ${trim.y})` }, spineNodes(book.pages[1], book.pages[0], book.style, { print, assets: book.assets, image, metrics, scope: "cover" })));
    if (o.marks) {
      const xs = [trim.x, trim.x + trim.w];
      const ys = [trim.y, trim.y + trim.h];
      const d = [...xs.map((x) => `M${x} 1V${slug - 2}M${x} ${media.h - 1}V${media.h - slug + 2}`), ...ys.map((y) => `M1 ${y}H${slug - 2}M${media.w - 1} ${y}H${media.w - slug + 2}`)].join("");
      nodes.push(h("path", { d, stroke: "#000000", "stroke-width": 0.09, fill: "none" }));
    }
    return { media, trim, bleed, pages, svg: toSvgString(h("svg", { xmlns: "http://www.w3.org/2000/svg", width: `${media.w}mm`, height: `${media.h}mm`, viewBox: `0 0 ${media.w} ${media.h}` }, nodes)) };
  });
}
