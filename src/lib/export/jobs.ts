import "server-only";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { nanoid } from "nanoid";
import { z } from "zod";
import { HttpError } from "../api";
import type { Book } from "../book/types";
import { db } from "../db";
import { dataPath } from "../files";
import { loadFonts, usedFonts } from "../fonts/server";
import { readBook } from "../projects";
import { toCmyk } from "./cmyk";
import { printImages } from "./images";
import { imageHref, renderPdf } from "./pdf";
import { buildSheets } from "./sheets";

export const exportOptions = z.object({ layout: z.enum(["pages", "spreads"]), marks: z.boolean(), part: z.enum(["all", "cover", "inside"]).default("all").describe("bei eigenem Umschlag: alles, nur Umschlag oder nur Innenteil") });
type Stored = z.infer<typeof exportOptions> & { book: Book };

// Über Hot-Reloads hinweg darf es nur eine Warteschlange geben.
const g = globalThis as unknown as { exportQueue?: { running: Map<string, AbortController>; busy: boolean; recovered: Promise<unknown> | null } };
const queue = (g.exportQueue ??= { running: new Map(), busy: false, recovered: null });

/** Nach einem Neustart sind laufende Aufträge verloren; wartende werden fortgesetzt. */
export async function recover() {
  queue.recovered ??= db.exportJob.updateMany({ where: { status: "RUNNING" }, data: { status: "FAILED", message: "Durch einen Neustart abgebrochen." } }).then(() => void work());
  await queue.recovered;
}
export async function enqueue(projectId: string, o: Stored) {
  await recover();
  const job = await db.exportJob.create({ data: { projectId, options: JSON.stringify(o), message: "Wartet" } });
  void work();
  return job;
}
export async function cancel(id: string) {
  await db.exportJob.updateMany({ where: { id, status: { in: ["QUEUED", "RUNNING"] } }, data: { status: "CANCELLED", message: "Abgebrochen" } });
  queue.running.get(id)?.abort(new Error("Abgebrochen"));
}

/** Ein Auftrag nach dem anderen: Chromium und Bildumrechnung brauchen viel Speicher. */
async function work() {
  if (queue.busy) return;
  queue.busy = true;
  try {
    for (;;) {
      const job = await db.exportJob.findFirst({ where: { status: "QUEUED" }, orderBy: { createdAt: "asc" }, include: { project: { include: { owner: true } } } });
      if (!job) return;
      const { count } = await db.exportJob.updateMany({ where: { id: job.id, status: "QUEUED" }, data: { status: "RUNNING" } });
      if (!count) continue;
      const stop = new AbortController();
      queue.running.set(job.id, stop);
      const report = (progress: number, message: string) => db.exportJob.updateMany({ where: { id: job.id, status: "RUNNING" }, data: { progress: Math.round(progress), message } }).catch(() => {});
      let dir: string | null = null;
      try {
        const { book, ...o } = JSON.parse(job.options) as Stored;
        const user = job.project.owner;
        await mkdir(dataPath("exports"), { recursive: true });
        dir = await mkdtemp(dataPath("exports", "tmp-"));
        let last = 0;
        const images = await printImages(user, book, (n, total) => { const p = (n / total) * 60; if (p - last >= 1 || n === total) { last = p; void report(p, `Bild ${n} von ${total}`); } }, stop.signal);
        const fonts = await loadFonts(user.id, usedFonts(book));
        const sheets = buildSheets(book, o, fonts.metrics, (_id, _fx, key) => { const i = images.get(key); return i ? { href: imageHref(key), region: i.region } : null; });
        await report(60, "Seiten werden gesetzt");
        let pdf = await renderPdf({ sheets, images, fonts: fonts.files, title: job.project.title, signal: stop.signal, onDone: (n) => void report(60 + (n / sheets.length) * 25, `Bogen ${n} von ${sheets.length}`) });
        if (book.print.colorMode === "cmyk") {
          await report(86, "Umwandlung in CMYK");
          const icc = await db.iccProfile.findFirst({ where: { id: book.print.iccProfileId ?? "", ownerId: user.id } });
          if (!icc) throw new Error("Das gewählte Farbprofil gibt es nicht mehr.");
          pdf = await toCmyk(pdf, { iccFile: dataPath("icc", icc.file), iccName: icc.name, workDir: dir, signal: stop.signal });
        }
        stop.signal.throwIfAborted();
        const file = `${nanoid()}.pdf`;
        await writeFile(dataPath("exports", file), pdf);
        const done = await db.exportJob.updateMany({ where: { id: job.id, status: "RUNNING" }, data: { status: "DONE", progress: 100, file, message: `${sheets.length} ${o.layout === "spreads" || book.print.cover ? "Bögen" : "Seiten"}` } });
        if (!done.count) await rm(dataPath("exports", file), { force: true });
      } catch (e) {
        if (!stop.signal.aborted) console.error("Export fehlgeschlagen:", e);
        await db.exportJob.updateMany({ where: { id: job.id, status: "RUNNING" }, data: { status: "FAILED", message: (e as Error).message.split("\n")[0].slice(0, 300) } }).catch(console.error);
      } finally {
        queue.running.delete(job.id);
        if (dir) await rm(dir, { recursive: true, force: true });
      }
    }
  } finally {
    queue.busy = false;
  }
}

export async function startExport(project: { id: string; document: string; blockedPeople: string }, o: z.infer<typeof exportOptions>) {
  if (await db.exportJob.count({ where: { projectId: project.id, status: { in: ["QUEUED", "RUNNING"] } } })) throw new HttpError(409, "Für dieses Buch läuft bereits ein Export.");
  // Momentaufnahme: Spätere Änderungen am Buch beeinflussen den laufenden Export nicht.
  return enqueue(project.id, { ...o, book: readBook(project) });
}
