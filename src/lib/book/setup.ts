import { z } from "zod";
import { sizedStyle, styleById } from "../design/styles";
import { routePage } from "../design/route";
import { arrangeBook, type Arranged, type ChapterTexts, type Group } from "../layout/chapters";
import { usable, withoutDuplicates } from "../layout/solver";
import { pagePrint, pageSide } from "./geometry";
import { hasRoute, minPages, planTrip, tripSchema, type Trip, type TripPlan } from "./trip";
import type { World } from "../geo/world";
import type { GetMetrics } from "../render/text";
import { newBook } from "./presets";
import type { Asset, Book, BookStyle, PrintSettings } from "./types";

export const CHAPTER_MODES = ["blank", "smart", "trip"] as const;
export type ChapterMode = (typeof CHAPTER_MODES)[number];

/** Die Antworten des Buch-Assistenten. Vorschau und Server bauen daraus dasselbe Buch. */
export const setupSchema = z.object({
  favoritesOnly: z.boolean().default(false),
  cover: z.object({
    design: z.enum(["title-photo", "title-ornament", "simple"]), photo: z.uuid().nullable().default(null),
    overline: z.string().trim().max(80).default(""), subtitle: z.string().trim().max(120).default(""),
  }),
  /** Ohne Kapitel, vom Code erkannt oder aus den Sammelspots der Reise */
  chapters: z.enum(CHAPTER_MODES).default("smart"),
  trip: tripSchema.optional(),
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

/** Die Reise zur Auswahl; null, wenn die Kapitel nicht aus ihr entstehen. Hier fallen auch doppelte Aufnahmen weg. */
export const tripOf = (photos: Asset[], setup: Pick<Setup, "favoritesOnly" | "chapters" | "trip">, world?: World | null): TripPlan | null =>
  setup.chapters === "trip" && setup.trip ? planTrip(withoutDuplicates(usable(selectPhotos(photos, setup))), setup.trip, world) : null;

/** Weltkarte für `composeBook`; die feine Landschaft kommt nur dazu, wenn die Routenseite gewünscht ist. */
export async function tripWorld(photos: Asset[], setup: Setup, load: () => Promise<World>, detail: (world: World, stops: { lat: number; lon: number }[]) => Promise<World>): Promise<World> {
  const world = await load(), plan = setup.trip?.route ? tripOf(photos, setup, world) : null;
  return plan ? detail(world, plan.stops) : world;
}

/** Vorgegebene Kapiteltitel: die Namen der Sammelspots, darüber die von Hand geschriebenen */
export function fixedTitles(photos: Asset[], setup: Setup): Record<string, string> {
  const out: Record<string, string> = {};
  for (const v of tripOf(photos, setup)?.visits ?? []) if (v.stop.name) out[v.id] = v.stop.name;
  for (const [id, title] of Object.entries(setup.chapterTitles)) if (title) out[id] = title;
  return out;
}

/** Die Reise hat mehr Kapitel als das Buch Seiten. Zusammengelegt wird nichts von selbst. */
export class TooFewPages extends Error {
  constructor(public needed: number) { super(`Für die Kapitel dieser Reise braucht das Buch mindestens ${needed} Seiten.`); }
}
/** Mindestzahl der Seiten, wie der Nutzer sie zählt; ein eigener Umschlag trägt den Titel außerhalb davon. */
export const tripPages = (plan: TripPlan, trip: Pick<Trip, "route">, print: PrintSettings) =>
  Math.max(1, Math.ceil((minPages(plan.visits, hasRoute(trip, plan)) - Number(!!print.cover)) / print.pageMultiple)) * print.pageMultiple;

export function composeBook(o: { book: Book; photos: Asset[]; title: string; setup: Setup; /** Nur für die Reise: Schätzung übers Meer und Karte auf der Routenseite */ world?: World | null; texts?: ChapterTexts; metrics?: GetMetrics; makeId: () => string }): Arranged & { book: Book } {
  const texts: ChapterTexts = { ...o.texts };
  for (const [id, title] of Object.entries(fixedTitles(o.photos, o.setup))) texts[id] = { ...texts[id], title };
  const photos = selectPhotos(o.photos, o.setup);
  const plan = tripOf(o.photos, o.setup, o.world), trip = o.setup.trip;
  if (plan && trip) {
    const needed = tripPages(plan, trip, o.book.print);
    if (o.book.pages.length - (o.book.print.cover ? 2 : 0) < needed) throw new TooFewPages(needed);
  }
  const chapters = plan ? plan.visits.map((v, i): Group => ({ id: v.id, title: v.stop.name, photos: v.photos, icon: trip!.icons && i ? plan.legs[i - 1].mode : undefined })) : o.setup.chapters !== "blank";
  const { print, style } = o.book;
  const intro = plan && hasRoute(trip!, plan) ? (index: number) => routePage({ plan, world: o.world, frame: trip!.frame, print: pagePrint(print, index), side: pageSide(index), style, metrics: o.metrics, makeId: o.makeId }) : undefined;
  const r = arrangeBook({ pages: o.book.pages, photos, print: o.book.print, style: o.book.style, title: o.title, chapters, intro, variety: o.setup.variety, cover: o.setup.cover, texts, metrics: o.metrics, makeId: o.makeId });
  const used = new Set(r.pages.flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" ? [e.assetId] : []))));
  const assets = { ...o.book.assets, ...Object.fromEntries(photos.filter((p) => used.has(p.id)).map(({ gps, ...p }) => { void gps; return [p.id, p]; })) };
  return { ...r, book: { ...o.book, pages: r.pages, assets } };
}
