import "server-only";
import type { AccessToken, User } from "@prisma/client";
import { newToken, sha256 } from "./crypto";
import { db } from "./db";

const PREFIX = "fotobuch_";
const DAY = 24 * 3600 * 1000;

/** Der Klartext entsteht nur hier und wird nirgends gespeichert. */
export async function createAccessToken(userId: string, o: { name: string; canWrite: boolean; days: number }) {
  const token = PREFIX + newToken();
  const row = await db.accessToken.create({ data: { userId, name: o.name, canWrite: o.canWrite, hash: sha256(token), expiresAt: new Date(Date.now() + o.days * DAY) } });
  return { token, id: row.id };
}

/** Liest „Authorization: Bearer …“; null, wenn das Token fehlt, unbekannt, widerrufen oder abgelaufen ist. */
export async function authenticate(req: Request): Promise<{ user: User; token: AccessToken } | null> {
  const value = /^Bearer\s+(\S{20,200})$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!value?.startsWith(PREFIX)) return null;
  const row = await db.accessToken.findUnique({ where: { hash: sha256(value) }, include: { user: true } });
  if (!row || row.expiresAt <= new Date()) return null;
  const { user, ...token } = row;
  // updateMany, weil das Token inzwischen widerrufen sein kann
  if (!token.lastUsedAt || Date.now() - token.lastUsedAt.getTime() > 60_000) await db.accessToken.updateMany({ where: { id: token.id }, data: { lastUsedAt: new Date() } });
  return { user, token };
}

const day = (d: Date) => d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
/** Die Zugänge eines Nutzers für die Anzeige, ohne Hash */
export async function accessList(userId: string) {
  const now = new Date();
  const rows = await db.accessToken.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  return rows.map((a) => ({ id: a.id, name: a.name, canWrite: a.canWrite, expired: a.expiresAt <= now, expires: day(a.expiresAt), lastUsed: a.lastUsedAt && day(a.lastUsedAt) }));
}
