import "server-only";
import type { User } from "@prisma/client";
import { facingIndex, spreads } from "../book/geometry";
import type { Book } from "../book/types";
import { loadFonts, usedFonts } from "../fonts/server";
import { mapLimit } from "../immich/assets";
import { previewImage } from "../imaging/preview";
import { imageHref, renderJpeg } from "./pdf";
import { buildSheets } from "./sheets";

let running = 0;
const waiting: (() => void)[] = [];
/** Höchstens zwei Browser gleichzeitig, jeder braucht einige hundert Megabyte. */
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  else running++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next(); else running--;
  }
}

/** Die Seiten, die ein Bild zeigt, dazu die Gegenseiten, von denen etwas über den Falz hereinragen kann. */
export function drawnPages(book: Book, index: number, spread: boolean) {
  const shown = spread ? spreads(book.pages.length, !!book.print.cover).find((s) => s.includes(index))!.filter((i) => i !== null) : [index];
  const facing = shown.map((i) => facingIndex(book.pages.length, i, !!book.print.cover));
  // Von den übrigen Seiten zählt nur, was von der Gegenseite über den Falz hereinragt.
  const pages = book.pages.map((p, i) => (shown.includes(i) ? p : { ...p, elements: facing.includes(i) ? p.elements.filter((e) => e.across !== "no") : [] }));
  return { shown, drawn: [...new Set([...shown, ...facing.filter((i) => i !== null)])], pages };
}

/** Zeichnet eine Seite oder Doppelseite mit demselben Renderer wie der Druck. */
export async function drawBook(user: User, source: Book, o: { index: number; spread: boolean; edge?: number; signal: AbortSignal }): Promise<Buffer> {
  const { shown, drawn, pages } = drawnPages(source, o.index, o.spread);
  const book: Book = { ...source, pages };
  const wanted = drawn.flatMap((i) => {
    const { id, background: bg, elements } = book.pages[i];
    return [
      ...(bg.type === "photo" && shown.includes(i) ? [{ key: `bg-${id}`, assetId: bg.assetId, effects: { blur: bg.blur }, big: true }] : []),
      ...elements.flatMap((e) => (e.type === "photo" && e.assetId ? [{ key: e.id, assetId: e.assetId, effects: e.effects, big: e.w > book.print.width * 0.6 }] : [])),
    ];
  });
  return slot(async () => {
    o.signal.throwIfAborted();
    const images = new Map<string, { data: Buffer }>();
    await mapLimit(wanted, 6, async (w) => {
      o.signal.throwIfAborted();
      const data = await previewImage(user, w.assetId, w.big ? "large" : "medium", w.effects).catch((e: { status?: number }) => { if (e.status === 404) return null; throw e; });
      if (data) images.set(w.key, { data });
    });
    const fonts = await loadFonts(user.id, usedFonts(book));
    const full = { x: 0, y: 0, w: 1, h: 1 };
    const [sheet] = buildSheets(book, { layout: o.spread ? "spreads" : "pages", marks: false, only: o.index }, fonts.metrics, (_id, _fx, key) => (images.has(key) ? { href: imageHref(key), region: full } : null));
    return renderJpeg({ sheet, images, fonts: fonts.files, edge: o.edge ?? (shown.length > 1 ? 1600 : 1100), signal: o.signal });
  });
}
