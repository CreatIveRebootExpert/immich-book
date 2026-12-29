import { z } from "zod";
import { sizedStyle, styleById } from "../design/styles";
import { arrangeBook, type Arranged, type ChapterTexts } from "../layout/chapters";
import type { GetMetrics } from "../render/text";
import { newBook } from "./presets";
import type { Asset, Book, BookStyle, PrintSettings } from "./types";

/** Die Antworten des Buch-Assistenten. Vorschau und Server bauen daraus dasselbe Buch. */
export const setupSchema = z.object({
  favoritesOnly: z.boolean().default(false),
  cover: z.object({
    design: z.enum(["title-photo", "title-ornament", "simple"]), photo: z.uuid().nullable().default(null),
    overline: z.string().trim().max(80).default(""), subtitle: z.string().trim().max(120).default(""),
  }),
  chapters: z.boolean().default(true),
  variety: z.enum(["calm", "varied", "creative"]).default("varied"),
  /** Selbst geschriebene Kapiteltitel, nach der Kennung des Kapitels */
  chapterTitles: z.record(z.uuid(), z.string().trim().max(60)).default({}),
});
export type Setup = z.infer<typeof setupSchema>;

export const designChoiceSchema = z.object({
  style: z.string().max(40).refine((id) => !!styleById(id), "Diesen Buchstil gibt es nicht."),
  titleFont: z.string().max(80).nullable().default(null), bodyFont: z.string().max(80).nullable().default(null),
  setup: setupSchema,
});
export type DesignChoice = z.infer<typeof designChoiceSchema>;

export function chosenStyle(d: Pick<DesignChoice, "style" | "titleFont" | "bodyFont">, print: PrintSettings): BookStyle {
  const style = sizedStyle(styleById(d.style)!.value, print);
  if (d.titleFont) style.roles.title.font = d.titleFont;
  if (d.bodyFont) style.roles.body.font = d.bodyFont;
  return d.titleFont || d.bodyFont ? { ...style, id: "eigen" } : style;
}

/** Leeres Buch im Stil: alle Seiten in seiner Papierfarbe */
export function styledBook(print: PrintSettings, pageCount: number, style: BookStyle, makeId: () => string): Book {
  const book = newBook(print, pageCount, makeId);
  return { ...book, style, pages: book.pages.map((p) => ({ ...p, background: { type: "color", color: style.colors.paper } })) };
}

export const selectPhotos = (photos: Asset[], setup: Pick<Setup, "favoritesOnly">) => (setup.favoritesOnly ? photos.filter((p) => p.favorite) : photos);

export function composeBook(o: { book: Book; photos: Asset[]; title: string; setup: Setup; texts?: ChapterTexts; metrics?: GetMetrics; makeId: () => string }): Arranged & { book: Book } {
  const texts: ChapterTexts = { ...o.texts };
  for (const [id, title] of Object.entries(o.setup.chapterTitles)) if (title) texts[id] = { ...texts[id], title };
  const photos = selectPhotos(o.photos, o.setup);
  const r = arrangeBook({ pages: o.book.pages, photos, print: o.book.print, style: o.book.style, title: o.title, chapters: o.setup.chapters, variety: o.setup.variety, cover: o.setup.cover, texts, metrics: o.metrics, makeId: o.makeId });
  const used = new Set(r.pages.flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" ? [e.assetId] : []))));
  const assets = { ...o.book.assets, ...Object.fromEntries(photos.filter((p) => used.has(p.id)).map((p) => [p.id, p])) };
  return { ...r, book: { ...o.book, pages: r.pages, assets } };
}
