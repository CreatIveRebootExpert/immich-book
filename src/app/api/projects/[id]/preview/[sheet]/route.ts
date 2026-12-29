import { z } from "zod";
import { notFound, route } from "@/lib/api";
import { sha256 } from "@/lib/crypto";
import { drawBook, drawnPages } from "@/lib/export/draw";
import { cached } from "@/lib/imaging/cache";
import { ownProject, readBook } from "@/lib/projects";

/** Zählt hoch, wenn sich die Darstellung ändert, sonst blieben alte Bilder im Cache. */
const VERSION = 1;
const EDGE = 1400;
const sheetSchema = z.union([z.literal("cover"), z.coerce.number().int().min(0).max(2000)]);

/**
 * Bild für die 3D-Vorschau: eine Seite oder `cover`. Bei eigenem Umschlag ist das der ganze Bogen
 * aus Rückseite, Rücken und Titelseite, sonst die erste Seite.
 */
export const GET = route<{ id: string; sheet: string }>(async (req, user, { id, sheet }) => {
  const project = await ownProject(user, id);
  const which = sheetSchema.safeParse(sheet);
  if (!which.success) throw notFound();
  const book = readBook(project);
  const index = which.data === "cover" ? 0 : which.data;
  const spread = which.data === "cover" && !!book.print.cover;
  if (index >= book.pages.length) throw notFound();

  // Der Schlüssel hängt nur an dem, was auf dem Bild landet: Änderungen an anderen Seiten lassen es stehen.
  const { drawn, pages } = drawnPages(book, index, spread);
  const assets = drawn.flatMap((i) => [
    ...(pages[i].background.type === "photo" ? [book.assets[pages[i].background.assetId]] : []),
    ...pages[i].elements.flatMap((e) => (e.type === "photo" && e.assetId ? [book.assets[e.assetId]] : [])),
  ]);
  const key = `sheet${VERSION}|${EDGE}|${sha256(JSON.stringify([index, spread, book.print, book.style, drawn.map((i) => [i, pages[i]]), assets]))}`;
  const etag = `"${sha256(key).slice(0, 32)}"`;
  const headers = { "content-type": "image/jpeg", "cache-control": "private, no-cache", etag };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  const data = await cached(user.id, key, () => drawBook(user, book, { index, spread, edge: EDGE, signal: AbortSignal.timeout(60_000) }));
  return new Response(new Uint8Array(data), { headers });
});
