import { redirect } from "next/navigation";
import { BookWizard } from "@/components/BookWizard";
import { Header } from "@/components/Header";
import { aiReady } from "@/lib/ai/key";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Neues Buch" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ format?: string }> }) {
  const user = await requireUser();
  if (!user.immichKeyEnc) redirect("/settings");
  const [icc, fonts] = await Promise.all([
    db.iccProfile.findMany({ where: { ownerId: user.id }, select: { id: true, name: true } }),
    db.font.findMany({ where: { ownerId: user.id }, select: { id: true, family: true, format: true } }),
  ]);
  return (
    <>
      <Header username={user.username} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-5 text-2xl font-semibold">Neues Buch</h1>
        {/* Vom Tisch im Raum kommt das gewählte Format mit */}
        <BookWizard icc={icc} fonts={fonts} aiReady={aiReady(user)} format={(await searchParams).format} />
      </main>
    </>
  );
}
