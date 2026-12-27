import { coverPages } from "@/lib/book/geometry";
import Link from "next/link";
import { DeleteProject } from "@/components/DeleteProject";
import { Header } from "@/components/Header";
import { readBook } from "@/lib/projects";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export default async function HomePage() {
  const user = await requireUser();
  const projects = await db.project.findMany({ where: { ownerId: user.id }, orderBy: { updatedAt: "desc" } });
  return (
    <>
      <Header username={user.username} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5 flex items-center">
          <h1 className="text-2xl font-semibold">Meine Bücher</h1>
          {user.immichKeyEnc && <Link href="/projects/new" className="btn btn-primary ml-auto">Neues Buch</Link>}
        </div>
        {!user.immichKeyEnc && (
          <div className="card mb-5 p-5">
            <p className="mb-3">Verbinde zuerst deinen Immich-Zugang, damit deine Alben zur Auswahl stehen.</p>
            <Link href="/settings" className="btn btn-primary">Immich verbinden</Link>
          </div>
        )}
        {projects.length === 0 && user.immichKeyEnc && <p className="text-muted">Noch kein Buch angelegt.</p>}
        <ul className="space-y-2">
          {projects.map((p) => {
            const { print, pages } = readBook(p);
            return (
              <li key={p.id} className="card flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={`/projects/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
                <span className="text-muted">{print.width} × {print.height} mm, {pages.length - coverPages(print)} Seiten{print.cover && " mit Umschlag"}, geändert {p.updatedAt.toLocaleDateString("de-DE")}</span>
                <span className="ml-auto"><DeleteProject id={p.id} /></span>
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
