import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { newToken, sha256 } from "./crypto";
import { db } from "./db";
import { env } from "./env";

const COOKIE = "fotobuch_session";
const LIFETIME_MS = 30 * 24 * 3600 * 1000;

export async function startSession(userId: string) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + LIFETIME_MS);
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.session.create({ data: { id: sha256(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https:"),
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: sha256(token) } });
  jar.delete(COOKIE);
}

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  return session && session.expiresAt > new Date() ? session.user : null;
});

/** Für Seiten: leitet ohne Anmeldung um. */
export async function requireUser() {
  const user = await currentUser();
  if (user) return user;
  redirect((await db.user.count()) === 0 ? "/setup" : "/login");
}
