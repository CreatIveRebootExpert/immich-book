import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EditorLoader } from "@/components/editor/EditorLoader";
import { aiReady } from "@/lib/ai/key";
import { db } from "@/lib/db";
import { blockedPeople, readBook, seriesSettings } from "@/lib/projects";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Buch bearbeiten" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const p = await db.project.findFirst({ where: { id: (await params).id, ownerId: user.id } });
  if (!p) notFound();
  const [icc, fonts] = await Promise.all([
    db.iccProfile.findMany({ where: { ownerId: user.id }, select: { id: true, name: true } }),
    db.font.findMany({ where: { ownerId: user.id }, select: { id: true, family: true, format: true } }),
  ]);
  return (
    <EditorLoader key={p.id} revision={p.revision} book={readBook(p)} icc={icc} fonts={fonts} aiReady={aiReady(user)}
      project={{ id: p.id, title: p.title, albumId: p.albumId, aiAllowImages: p.aiAllowImages, aiAllowNames: p.aiAllowNames, blockedPeople: blockedPeople(p), series: seriesSettings(p) }} />
  );
}
