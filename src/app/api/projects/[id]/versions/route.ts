import { z } from "zod";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { bookSchema } from "@/lib/book/schema";
import { addVersion, ownProject } from "@/lib/projects";

type P = { id: string };
export const GET = route<P>(async (_req, user, { id }) => {
  await ownProject(user, id);
  return Response.json({ versions: await db.projectVersion.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" }, select: { id: true, reason: true, createdAt: true } }) });
});
export const POST = route<P>(async (req, user, { id }) => {
  const project = await ownProject(user, id);
  const { reason, book } = z.object({ reason: z.string().trim().min(1).max(120), book: bookSchema.optional() }).parse(await req.json());
  await addVersion(id, reason, book ? JSON.stringify(book) : project.document);
  return Response.json({ ok: true });
});
