import { z } from "zod";
import { HttpError, notFound, route } from "@/lib/api";
import { bookSchema } from "@/lib/book/schema";
import { seriesSettingsSchema } from "@/lib/book/series";
import { db } from "@/lib/db";
import { discard } from "@/lib/files";
import { ownProject, readBook, saveBook } from "@/lib/projects";

type P = { id: string };

export const GET = route<P>(async (req, user, { id }) => {
  const p = await ownProject(user, id);
  // Der Editor fragt regelmäßig nach; ohne neuen Stand reicht die Revision.
  if (new URL(req.url).searchParams.get("since") === String(p.revision)) return Response.json({ revision: p.revision });
  return Response.json({ revision: p.revision, book: readBook(p) });
});

export const PUT = route<P>(async (req, user, { id }) => {
  await ownProject(user, id);
  const { revision, book } = z.object({ revision: z.number().int(), book: bookSchema }).parse(await req.json());
  const next = await saveBook(user, id, revision, book);
  if (next === null) throw new HttpError(409, "Das Buch wurde in einem anderen Fenster geändert.", "conflict");
  return Response.json({ revision: next });
});

const settings = z.object({
  title: z.string().trim().min(1, "Bitte einen Titel eingeben.").max(120), albumId: z.uuid(), aiAllowImages: z.boolean(), aiAllowNames: z.boolean(),
  blockedPeople: z.array(z.uuid()).max(200),
  series: seriesSettingsSchema,
}).partial();
export const PATCH = route<P>(async (req, user, { id }) => {
  const { blockedPeople, series, ...data } = settings.parse(await req.json());
  const { count } = await db.project.updateMany({ where: { id, ownerId: user.id }, data: { ...data, ...(blockedPeople ? { blockedPeople: JSON.stringify(blockedPeople) } : {}), ...(series ? { series: JSON.stringify(series) } : {}) } });
  if (!count) throw notFound();
  return Response.json({ ok: true });
});

export const DELETE = route<P>(async (_req, user, { id }) => {
  await ownProject(user, id);
  const jobs = await db.exportJob.findMany({ where: { projectId: id, file: { not: null } }, select: { file: true } });
  await db.project.delete({ where: { id } });
  await Promise.all(jobs.map((j) => discard("exports", j.file!)));
  return Response.json({ ok: true });
});
