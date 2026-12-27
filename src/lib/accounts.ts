import "server-only";
import { z } from "zod";
import { hashPassword, verifyPassword } from "./crypto";
import { rm } from "node:fs/promises";
import { db } from "./db";
import { dataPath, discard } from "./files";

export const credentials = z.object({
  username: z.string().trim().toLowerCase().min(3, "Der Benutzername braucht mindestens 3 Zeichen.").max(40)
    .regex(/^[a-z0-9._-]+$/, "Im Benutzernamen sind nur a-z, 0-9, Punkt, Strich und Unterstrich erlaubt."),
  password: z.string().min(10, "Das Passwort braucht mindestens 10 Zeichen.").max(200),
});

/** Legt nur dann den Admin an, wenn es noch keinen Nutzer gibt. */
export async function createFirstAdmin(input: unknown) {
  const { username, password } = credentials.parse(input);
  const passwordHash = await hashPassword(password);
  return db.$transaction(async (tx) => {
    if ((await tx.user.count()) > 0) return null;
    return tx.user.create({ data: { username, passwordHash, role: "ADMIN" } });
  });
}

export async function createUser(input: unknown) {
  const { username, password } = credentials.parse(input);
  if (await db.user.findUnique({ where: { username } })) return null;
  return db.user.create({ data: { username, passwordHash: await hashPassword(password) } });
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

const attempts = new Map<string, { n: number; until: number }>();
const DUMMY = `${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(32).toString("base64")}`;

export async function authenticate(usernameRaw: string, password: string) {
  const username = usernameRaw.trim().toLowerCase().slice(0, 40);
  const now = Date.now();
  if (attempts.size > 1000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const a = attempts.get(username);
  if (a && a.until > now && a.n >= 8) return "blocked" as const;
  const user = await db.user.findUnique({ where: { username } });
  // Auch bei unbekanntem Namen rechnen, damit die Antwortzeit nichts verrät.
  const ok = await verifyPassword(password.slice(0, 200), user?.passwordHash ?? DUMMY);
  if (user && ok) {
    attempts.delete(username);
    return user;
  }
  attempts.set(username, { n: a && a.until > now ? a.n + 1 : 1, until: now + 10 * 60_000 });
  return null;
}
