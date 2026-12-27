import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { NewProject } from "@/components/NewProject";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Neues Buch" };

export default async function NewProjectPage() {
  const user = await requireUser();
  if (!user.immichKeyEnc) redirect("/settings");
  const icc = await db.iccProfile.findMany({ where: { ownerId: user.id }, select: { id: true, name: true } });
  return (
    <>
      <Header username={user.username} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-5 text-2xl font-semibold">Neues Buch</h1>
        <NewProject icc={icc} />
      </main>
    </>
  );
}
