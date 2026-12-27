import { stat } from "node:fs/promises";
import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";
import { exportOptions, recover, startExport } from "@/lib/export/jobs";
import { dataPath } from "@/lib/files";
import { ownProject } from "@/lib/projects";

type P = { id: string };
export const GET = route<P>(async (_req, user, { id }) => {
  await ownProject(user, id);
  await recover();
  const rows = await db.exportJob.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, status: true, progress: true, message: true, createdAt: true, file: true } });
  const jobs = await Promise.all(rows.map(async ({ file, ...j }) => ({ ...j, size: file ? await stat(dataPath("exports", file)).then((s) => s.size, () => null) : null })));
  return Response.json({ jobs });
});
export const POST = route<P>(async (req, user, { id }) => {
  const project = await ownProject(user, id);
  const o = exportOptions.parse(await req.json());
  if (await db.exportJob.count({ where: { projectId: id, status: { in: ["QUEUED", "RUNNING"] } } })) throw new HttpError(409, "Für dieses Buch läuft bereits ein Export.");
  return Response.json({ id: (await startExport(project, o)).id }, { status: 202 });
});
