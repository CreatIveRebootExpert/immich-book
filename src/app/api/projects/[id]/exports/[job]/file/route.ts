import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { notFound, route } from "@/lib/api";
import { db } from "@/lib/db";
import { dataPath } from "@/lib/files";
import { ownProject } from "@/lib/projects";

export const GET = route<{ id: string; job: string }>(async (_req, user, { id, job }) => {
  const project = await ownProject(user, id);
  const row = await db.exportJob.findFirst({ where: { id: job, projectId: id, status: "DONE" } });
  if (!row?.file) throw notFound();
  const path = dataPath("exports", row.file);
  const info = await stat(path).catch(() => { throw notFound(); });
  const name = `${project.title.replace(/[\\/:*?"<>|\p{Cc}]/gu, " ").trim() || "Fotobuch"}.pdf`;
  return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream, {
    headers: { "content-type": "application/pdf", "content-length": String(info.size), "content-disposition": `attachment; filename="Fotobuch.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store" },
  });
});
