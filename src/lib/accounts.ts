import "server-only";
import { rm } from "node:fs/promises";
import type { User } from "@prisma/client";
import { HttpError } from "./api";
import { decryptSecret, encryptSecret } from "./crypto";
import { db } from "./db";
import { dataPath, discard } from "./files";
import { ImmichClient, type Login } from "./immich/client";

/** Wem gehört der gespeicherte Key? `null`, wenn er fehlt, unlesbar oder ungültig ist. Ist Immich gestört, wirft es. */
async function keyOwner(user: User, check: (c: ImmichClient) => Promise<{ id: string }>): Promise<string | null> {
  if (!user.immichKeyEnc) return null;
  let key: string;
  try {
    key = decryptSecret(user.immichKeyEnc, user.id);
  } catch {
    return null;
  }
  try {
    return (await check(new ImmichClient(key))).id;
  } catch (e) {
    if (e instanceof HttpError && (e.code === "immich_key_invalid" || e.code === "immich_permission")) return null;
    throw e;
  }
}

/** Konto aus der Zeit eigener Passwörter: das gerade angemeldete, sonst das, dessen API-Key diesem Immich-Nutzer gehört. */
async function findOldAccount(immichId: string, current: User | null) {
  if (current && !current.immichId) return current;
  for (const user of await db.user.findMany({ where: { immichId: null, immichKeyEnc: { not: null } }, orderBy: { createdAt: "asc" } }))
    if ((await keyOwner(user, (c) => c.me())) === immichId) return user;
  return null;
}

/** Findet oder erstellt das Konto zu einer von Immich bestätigten Anmeldung und sorgt für einen gültigen API-Key. */
export async function signIn(login: Login, current: User | null = null): Promise<User> {
  const data = { immichId: login.id, username: login.name, role: login.admin ? "ADMIN" : "USER" } as const;
  const known = (await db.user.findUnique({ where: { immichId: login.id } })) ?? (await findOldAccount(login.id, current));
  const user = known
    ? await db.user.update({ where: { id: known.id }, data })
    : await db.user.upsert({ where: { immichId: login.id }, create: data, update: data });
  if ((await keyOwner(user, (c) => c.verify())) === login.id) return user;
  const key = await new ImmichClient({ session: login.token }).createKey();
  return db.user.update({ where: { id: user.id }, data: { immichKeyEnc: encryptSecret(key, user.id) } });
}

/** Löscht ein Konto samt Büchern, Profilen, Schriften, Exporten und Bildcache. */
export async function deleteUser(id: string) {
  const user = await db.user.findUnique({ where: { id }, select: { iccProfiles: { select: { file: true } }, fonts: { select: { file: true } }, projects: { select: { exports: { where: { file: { not: null } }, select: { file: true } } } } } });
  if (!user) return;
  await db.user.delete({ where: { id } });
  await Promise.all([
    ...user.iccProfiles.map((f) => discard("icc", f.file)), ...user.fonts.map((f) => discard("fonts", f.file)),
    ...user.projects.flatMap((p) => p.exports.map((f) => discard("exports", f.file!))), rm(dataPath("cache", id), { recursive: true, force: true }),
  ]);
}
