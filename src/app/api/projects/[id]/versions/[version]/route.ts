import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { ownProject, readBook } from "@/lib/projects";

export const GET = route<{ id: string; version: string }>(async (_req, user, { id, version }) => {
  const project = await ownProject(user, id);
  const row = await db.projectVersion.findFirst({ where: { id: version, projectId: id } });
  if (!row) throw notFound();
  return Response.json({ book: readBook({ document: row.document, blockedPeople: project.blockedPeople }) });
});
