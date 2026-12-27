import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { loginAction } from "../actions";

export const metadata = { title: "Anmelden" };

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  if ((await db.user.count()) === 0) redirect("/setup");
  return (
    <main className="mx-auto mt-[18vh] w-full max-w-sm px-4">
      <h1 className="mb-4 text-2xl font-semibold">Fotobuch</h1>
      <div className="card p-5"><AuthForm action={loginAction} submit="Anmelden" /></div>
    </main>
  );
}
