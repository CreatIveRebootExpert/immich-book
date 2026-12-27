"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { authenticate, createFirstAdmin, createUser, deleteUser } from "@/lib/accounts";
import { endSession, requireUser, startSession } from "@/lib/session";

export type FormState = { error?: string; ok?: string };
const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const message = (e: unknown) => {
  if (e instanceof ZodError) return e.issues[0].message;
  throw e;
};

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const user = await createFirstAdmin({ username: text(form, "username"), password: text(form, "password") });
    if (!user) return { error: "Die Einrichtung ist bereits abgeschlossen." };
    await startSession(user.id);
  } catch (e) {
    return { error: message(e) };
  }
  redirect("/");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await authenticate(text(form, "username"), text(form, "password"));
  if (user === "blocked") return { error: "Zu viele Fehlversuche. Bitte in 10 Minuten erneut versuchen." };
  if (!user) return { error: "Benutzername oder Passwort ist falsch." };
  await startSession(user.id);
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function createUserAction(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  if (me.role !== "ADMIN") return { error: "Nur Admins dürfen Nutzer anlegen." };
  try {
    const user = await createUser({ username: text(form, "username"), password: text(form, "password") });
    if (!user) return { error: "Diesen Benutzernamen gibt es schon." };
    revalidatePath("/settings");
    return { ok: `Nutzer „${user.username}“ angelegt.` };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function deleteUserAction(form: FormData) {
  const me = await requireUser();
  const id = text(form, "id");
  if (me.role === "ADMIN" && id !== me.id) await deleteUser(id);
  revalidatePath("/settings");
}
