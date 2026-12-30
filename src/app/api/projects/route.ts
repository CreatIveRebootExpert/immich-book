import type { User } from "@prisma/client";
import { nanoid } from "nanoid";
import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { newBook } from "@/lib/book/presets";
import { printSchema } from "@/lib/book/schema";
import { seriesSettingsSchema, type SeriesSettings } from "@/lib/book/series";
import { tripWorld, chosenStyle, composeBook, designChoiceSchema, selectPhotos, styledBook, TooFewPages, type DesignChoice } from "@/lib/book/setup";
import type { PrintSettings } from "@/lib/book/types";
import { db } from "@/lib/db";
import { styleFonts } from "@/lib/design/apply";
import { resolveFace } from "@/lib/fonts/catalog";
import { loadFonts } from "@/lib/fonts/server";
import { serverDetail, serverWorld } from "@/lib/geo/server";
import { albumAssets } from "@/lib/immich/assets";
import { usable } from "@/lib/layout/solver";
import { annotate } from "@/lib/selection";

const input = z.object({
  title: z.string().trim().min(1, "Bitte einen Titel eingeben.").max(120),
  albumId: z.uuid("Bitte ein Album wählen."),
  pageCount: z.number().int().min(2).max(300),
  print: printSchema,
  /** Ohne Angabe entsteht ein leeres Buch. */
  design: designChoiceSchema.optional(),
  aiAllowNames: z.boolean().default(false),
  blockedPeople: z.array(z.uuid()).max(200).default([]),
  series: seriesSettingsSchema.default({ off: false, picks: {} }),
}).refine((i) => i.pageCount % i.print.pageMultiple === 0, { message: "Die Seitenzahl muss ein Vielfaches des Bogenteilers sein." });

const makeId = () => nanoid(10);

async function arranged(user: User, albumId: string, title: string, pageCount: number, print: PrintSettings, design: DesignChoice, blocked: string[], series: SeriesSettings) {
  for (const family of [design.titleFont, design.bodyFont])
    if (family && !resolveFace(family, false, false) && !(await db.font.count({ where: { ownerId: user.id, family } })))
      throw new HttpError(422, `Die Schrift „${family}“ gibt es nicht.`);
  const photos = await annotate(user, await albumAssets(user, albumId, undefined, !!design.setup.trip), blocked, series);
  if (!usable(selectPhotos(photos, design.setup)).length) throw new HttpError(422, design.setup.favoritesOnly ? "Im Album ist kein passendes Foto als Favorit markiert." : "Im Album sind keine passenden Fotos.");
  const style = chosenStyle(design, print);
  const { metrics } = await loadFonts(user.id, styleFonts(style));
  const world = design.setup.chapters === "trip" ? await tripWorld(photos, design.setup, serverWorld, serverDetail) : null;
  try {
    return composeBook({ book: styledBook(print, pageCount, style, makeId), photos, title, setup: design.setup, world, metrics, makeId }).book;
  } catch (e) {
    throw e instanceof TooFewPages ? new HttpError(422, e.message) : e;
  }
}

export const POST = route(async (req, user) => {
  const { title, albumId, pageCount, print, design, aiAllowNames, blockedPeople, series } = input.parse(await req.json());
  const book = design ? await arranged(user, albumId, title, pageCount, print, design, blockedPeople, series) : newBook(print, pageCount, makeId);
  const project = await db.project.create({ data: { ownerId: user.id, title, albumId, aiAllowNames, blockedPeople: JSON.stringify(blockedPeople), series: JSON.stringify(series), document: JSON.stringify(book) } });
  return Response.json({ id: project.id }, { status: 201 });
});
