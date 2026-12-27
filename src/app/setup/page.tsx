import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { db } from "@/lib/db";
import { setupAction } from "../actions";

export const metadata = { title: "Einrichtung" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if ((await db.user.count()) > 0) redirect("/login");
  return (
    <main className="mx-auto mt-[18vh] w-full max-w-sm px-4">
      <h1 className="mb-1 text-2xl font-semibold">Fotobuch einrichten</h1>
      <p className="mb-4 text-muted">Dieses erste Konto wird Admin und kann weitere Nutzer anlegen.</p>
      <div className="card p-5"><AuthForm action={setupAction} submit="Konto anlegen" isNew /></div>
    </main>
  );
}
