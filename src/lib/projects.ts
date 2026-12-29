import "server-only";
import type { AccessToken, Prisma, Project, User } from "@prisma/client";
import { notFound } from "./api";
import { avoidBlocked } from "./book/blocked";
import { bookSchema, type Book } from "./book/schema";
import { seriesSettingsSchema, type SeriesSettings } from "./book/series";
import { db } from "./db";

/** Einziger Weg zu einem Projekt: fremde und unbekannte Projekte sind nicht unterscheidbar. */
export async function ownProject(user: Pick<User, "id">, id: string): Promise<Project> {
  const project = await db.project.findFirst({ where: { id, ownerId: user.id } });
  if (!project) throw notFound();
  return project;
}

export const blockedPeople = (project: Pick<Project, "blockedPeople">): string[] => JSON.parse(project.blockedPeople || "[]");

export const seriesSettings = (project: Pick<Project, "series">): SeriesSettings => seriesSettingsSchema.parse(JSON.parse(project.series || "{}"));

/** Die Vermerke zu gesperrten Personen folgen beim Lesen immer der aktuellen Liste. */
export function readBook(project: Pick<Project, "document" | "blockedPeople">): Book {
  const book = bookSchema.parse(JSON.parse(project.document));
  return { ...book, assets: Object.fromEntries(avoidBlocked(Object.values(book.assets), blockedPeople(project)).map((a) => [a.id, a])) };
}

/** Speichert nur auf Basis der zuletzt gelesenen Revision; null bei Konflikt. */
export async function saveBook(user: Pick<User, "id">, id: string, revision: number, book: Book): Promise<number | null> {
  const { count } = await db.project.updateMany({
    where: { id, ownerId: user.id, revision }, data: { document: JSON.stringify(book), revision: { increment: 1 } },
  });
  return count ? revision + 1 : null;
}

const KEEP_VERSIONS = 30;
/** Stände von Nutzer und Agent werden getrennt gezählt, damit keiner die des anderen verdrängt. */
export async function addVersion(projectId: string, reason: string, document: string, byAgent = false, tx: Prisma.TransactionClient = db) {
  await tx.projectVersion.create({ data: { projectId, reason, document, byAgent } });
  const old = await tx.projectVersion.findMany({ where: { projectId, byAgent }, orderBy: { createdAt: "desc" }, skip: KEEP_VERSIONS, select: { id: true } });
  if (old.length) await tx.projectVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
}

const AGENT_PAUSE_MS = 60 * 60_000;
/**
 * Speichert für einen Agenten; null bei Konflikt. Vor der ersten Änderung, nach einer Pause und wenn zwischendurch
 * jemand anderes gespeichert hat, entsteht in derselben Transaktion ein Zwischenstand. `always` erzwingt ihn.
 */
export function saveByAgent(token: Pick<AccessToken, "id" | "name">, project: Project, book: Book, always?: string): Promise<number | null> {
  return db.$transaction(async (tx) => {
    const revision = project.revision + 1;
    const { count } = await tx.project.updateMany({ where: { id: project.id, ownerId: project.ownerId, revision: project.revision }, data: { document: JSON.stringify(book), revision } });
    if (!count) return null;
    const key = { projectId_tokenId: { projectId: project.id, tokenId: token.id } };
    const last = await tx.agentChange.findUnique({ where: key });
    if (always || !last || last.revision !== project.revision || Date.now() - last.at.getTime() > AGENT_PAUSE_MS)
      await addVersion(project.id, always ?? `Vor Änderungen durch ${token.name}`, project.document, true, tx);
    const now = { revision, at: new Date() };
    await tx.agentChange.upsert({ where: key, create: { projectId: project.id, tokenId: token.id, ...now }, update: now });
    return revision;
  });
}
