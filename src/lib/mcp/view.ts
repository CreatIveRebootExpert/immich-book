import "server-only";
import { facingIndex, spreads } from "../book/geometry";
import { mapTexts } from "../book/parts";
import type { Book } from "../book/types";
import { imageHref, renderJpeg } from "../export/pdf";
import { buildSheets } from "../export/sheets";
import { loadFonts, usedFonts } from "../fonts/server";
import { mapLimit } from "../immich/assets";
import { previewImage } from "../imaging/preview";
import { needImages, type Agent, type OpenBook } from "./book";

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

/** Zeichnet eine Seite oder Doppelseite mit demselben Renderer wie der Druck. */
export async function viewPage(agent: Agent, o: OpenBook, index: number, spread: boolean, signal: AbortSignal): Promise<Buffer> {
  needImages(o);
  // Ohne Namensfreigabe stehen Namen auch auf dem Bild der Seite nicht im Klartext.
  const book: Book = { ...o.book, pages: o.book.pages.map((p) => ({ ...p, elements: p.elements.map((e) => mapTexts(e, o.say)) })) };
  const shown = spread ? spreads(book.pages.length, !!book.print.cover).find((s) => s.includes(index))!.filter((i) => i !== null) : [index];
  // Von den übrigen Seiten zählt nur, was von der Gegenseite über den Falz hereinragt.
  const facing = shown.map((i) => facingIndex(book.pages.length, i, !!book.print.cover));
  book.pages = book.pages.map((p, i) => (shown.includes(i) ? p : { ...p, elements: facing.includes(i) ? p.elements.filter((e) => e.across !== "no") : [] }));
  const drawn = [...new Set([...shown, ...facing.filter((i) => i !== null)])];
  const wanted = drawn.flatMap((i) => {
    const { id, background: bg, elements } = book.pages[i];
    return [
      ...(bg.type === "photo" && shown.includes(i) ? [{ key: `bg-${id}`, assetId: bg.assetId, effects: { blur: bg.blur }, big: true }] : []),
      ...elements.flatMap((e) => (e.type === "photo" && e.assetId ? [{ key: e.id, assetId: e.assetId, effects: e.effects, big: e.w > book.print.width * 0.6 }] : [])),
    ];
  });
  const images = new Map<string, { data: Buffer }>();
  await mapLimit(wanted, 6, async (w) => {
    signal.throwIfAborted();
    const data = await previewImage(agent.user, w.assetId, w.big ? "large" : "medium", w.effects).catch((e: { status?: number }) => { if (e.status === 404) return null; throw e; });
    if (data) images.set(w.key, { data });
  });
  const fonts = await loadFonts(agent.user.id, usedFonts(book));
  const full = { x: 0, y: 0, w: 1, h: 1 };
  const [sheet] = buildSheets(book, { layout: spread ? "spreads" : "pages", marks: false, only: index }, fonts.metrics, (_id, _fx, key) => (images.has(key) ? { href: imageHref(key), region: full } : null));
  return slot(() => renderJpeg({ sheet, images, fonts: fonts.files, edge: shown.length > 1 ? 1600 : 1100, signal }));
}
