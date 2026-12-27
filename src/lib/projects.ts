import "server-only";
import type { Project, User } from "@prisma/client";
import { notFound } from "./api";
import { bookSchema, type Book } from "./book/schema";
import { db } from "./db";

/** Einziger Weg zu einem Projekt: fremde und unbekannte Projekte sind nicht unterscheidbar. */
export async function ownProject(user: Pick<User, "id">, id: string): Promise<Project> {
  const project = await db.project.findFirst({ where: { id, ownerId: user.id } });
  if (!project) throw notFound();
  return project;
}

export const readBook = (project: Pick<Project, "document">): Book => bookSchema.parse(JSON.parse(project.document));

/** Speichert nur auf Basis der zuletzt gelesenen Revision; null bei Konflikt. */
export async function saveBook(user: Pick<User, "id">, id: string, revision: number, book: Book): Promise<number | null> {
  const { count } = await db.project.updateMany({
    where: { id, ownerId: user.id, revision }, data: { document: JSON.stringify(book), revision: { increment: 1 } },
  });
  return count ? revision + 1 : null;
}

const KEEP_VERSIONS = 30;
export async function addVersion(projectId: string, reason: string, document: string) {
  await db.projectVersion.create({ data: { projectId, reason, document } });
  const old = await db.projectVersion.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, skip: KEEP_VERSIONS, select: { id: true } });
  if (old.length) await db.projectVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
}
