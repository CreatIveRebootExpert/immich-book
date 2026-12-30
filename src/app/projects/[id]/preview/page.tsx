import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PreviewLoader } from "@/components/scene/PreviewLoader";
import { db } from "@/lib/db";
import { shelfBook } from "@/lib/library";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "3D-Vorschau" };

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const p = await db.project.findFirst({ where: { id: (await params).id, ownerId: user.id } });
  if (!p) notFound();
  const fonts = await db.font.findMany({ where: { ownerId: user.id }, select: { id: true, family: true, format: true } });
  return (
    <div className="relative flex h-dvh flex-col">
      <header className="glass absolute inset-x-3 top-3 z-10 flex items-center gap-3 rounded-full px-3 py-2">
        <Link href="/" className="btn">Bücher</Link>
        <h1 className="truncate text-base font-semibold">{p.title}</h1>
        <Link href={`/projects/${p.id}`} className="btn btn-primary ml-auto">Bearbeiten</Link>
      </header>
      <PreviewLoader key={p.id} book={shelfBook(p)} fonts={fonts} />
    </div>
  );
}
