import "server-only";
import { mapTexts } from "../book/parts";
import type { Book } from "../book/types";
import { drawBook } from "../export/draw";
import { needImages, type Agent, type OpenBook } from "./book";

/** Zeichnet eine Seite oder Doppelseite mit demselben Renderer wie der Druck. */
export async function viewPage(agent: Agent, o: OpenBook, index: number, spread: boolean, signal: AbortSignal): Promise<Buffer> {
  needImages(o);
  // Ohne Namensfreigabe stehen Namen auch auf dem Bild der Seite nicht im Klartext.
  const book: Book = { ...o.book, pages: o.book.pages.map((p) => ({ ...p, elements: p.elements.map((e) => mapTexts(e, o.say)) })) };
  return drawBook(agent.user, book, { index, spread, signal });
}
