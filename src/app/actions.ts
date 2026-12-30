"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { deleteUser } from "@/lib/accounts";
import { HttpError } from "@/lib/api";
import { startLogin } from "@/lib/login";
import { endSession, requireUser } from "@/lib/session";

export type FormState = { error?: string };

/** Weiter zum Anmeldedienst, den Immich nutzt. Zurück geht es über /api/auth/callback. */
export async function loginAction(): Promise<FormState> {
  let url: string;
  try {
    url = await startLogin();
  } catch (e) {
    if (e instanceof HttpError) return { error: e.message };
    throw e;
  }
  redirect(url);
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function deleteUserAction(form: FormData) {
  const me = await requireUser();
  const id = String(form.get("id") ?? "");
  if (me.role === "ADMIN" && id !== me.id) await deleteUser(id);
  revalidatePath("/settings");
}
