import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { cancel } from "@/lib/export/jobs";
import { discard } from "@/lib/files";
import { ownProject } from "@/lib/projects";

/** Bricht einen laufenden Export ab oder entfernt einen beendeten samt Datei. */
export const DELETE = route<{ id: string; job: string }>(async (_req, user, { id, job }) => {
  await ownProject(user, id);
  const row = await db.exportJob.findFirst({ where: { id: job, projectId: id } });
  if (!row) throw notFound();
  if (row.status === "QUEUED" || row.status === "RUNNING") await cancel(job);
  else {
    await db.exportJob.delete({ where: { id: job } });
    if (row.file) await discard("exports", row.file);
  }
  return Response.json({ ok: true });
});
