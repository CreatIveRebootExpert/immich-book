import { nanoid } from "nanoid";
import { z } from "zod";
import { route } from "@/lib/api";
import { newBook } from "@/lib/book/presets";
import { printSchema } from "@/lib/book/schema";
import { db } from "@/lib/db";

const input = z.object({
  title: z.string().trim().min(1, "Bitte einen Titel eingeben.").max(120),
  albumId: z.uuid("Bitte ein Album wählen."),
  pageCount: z.number().int().min(2).max(300),
  print: printSchema,
}).refine((i) => i.pageCount % i.print.pageMultiple === 0, { message: "Die Seitenzahl muss ein Vielfaches des Bogenteilers sein." });

export const POST = route(async (req, user) => {
  const { title, albumId, pageCount, print } = input.parse(await req.json());
  const project = await db.project.create({ data: { ownerId: user.id, title, albumId, document: JSON.stringify(newBook(print, pageCount, () => nanoid(10))) } });
  return Response.json({ id: project.id }, { status: 201 });
});
