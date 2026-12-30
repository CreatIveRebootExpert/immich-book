"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { setCustomFonts } from "@/lib/fonts/browser";
import type { CustomFont } from "@/lib/fonts/catalog";
import type { ShelfBook } from "@/lib/library";
import type { Access } from "./AgentAccess";
import { DeleteProject } from "./DeleteProject";
import { Header } from "./Header";
import { AgentPanel } from "./scene/AgentPanel";
import { useNarrow, useWebgl } from "./scene/support";

// Erst im Browser laden: three.js gehört nur zum Raum, nicht in die Liste.
const Room = dynamic(() => import("./scene/Room"), { ssr: false, loading: () => <p className="p-6 text-muted">Der Raum wird eingerichtet …</p> });

type View = "room" | "list";
const KEY = "fotobuch-ansicht";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const stored = () => localStorage.getItem(KEY) as View | null;
const choose = (v: View) => { localStorage.setItem(KEY, v); listeners.forEach((l) => l()); };

export function Library({ books, access, endpoint, held, connected, username, fonts }: { books: ShelfBook[]; access: Access[]; endpoint: string; held: string | null; connected: boolean; username: string; fonts: CustomFont[] }) {
  // Vor den Effekten der Kinder, die schon die Schrift des Buchrückens laden
  setCustomFonts(fonts);
  const router = useRouter();
  const webgl = useWebgl();
  const narrow = useNarrow();
  const choice = useSyncExternalStore(subscribe, stored, () => null);
  const view: View | null = webgl === null ? null : !webgl ? "list" : choice ?? (narrow ? "list" : "room");
  const [agent, setAgent] = useState(false);

  // Damit die Figur merkt, dass ein Agent gerade an einem Buch arbeitet
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 30_000);
    return () => clearInterval(timer);
  }, [router]);

  const panel = agent && <AgentPanel access={access} endpoint={endpoint} onClose={() => setAgent(false)} />;

  // Der Raum füllt das Fenster; alle Knöpfe sind dort Gegenstände.
  if (view !== "list") return (
    <main className="flex h-dvh min-h-[520px] flex-col">
      <h1 className="sr-only">Meine Bücher</h1>
      {view === "room" && <Room books={books} held={held} connected={connected} hasAccess={access.some((a) => !a.expired)} username={username} onAgent={() => setAgent(true)} onList={() => choose("list")} />}
      {panel}
    </main>
  );
  return (
    <>
      <Header username={username} />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-2xl font-semibold">Meine Bücher</h1>
          {webgl && (
            <div className="flex gap-1" role="group" aria-label="Ansicht">
              <button className="btn" aria-pressed={false} onClick={() => choose("room")}>Raum</button>
              <button className="btn" aria-pressed={true}>Liste</button>
            </div>
          )}
          <button className="btn" onClick={() => setAgent(true)}>KI-Agent</button>
          {connected && <Link href="/projects/new" className="btn btn-primary">Neues Buch</Link>}
        </div>
        {!connected && (
          <div className="card mb-5 p-5">
            <p className="mb-3">Verbinde zuerst deinen Immich-Zugang, damit deine Alben zur Auswahl stehen.</p>
            <Link href="/settings" className="btn btn-primary">Immich verbinden</Link>
          </div>
        )}
          {books.length === 0 && connected && <p className="text-muted">Noch kein Buch angelegt.</p>}
          <ul className="space-y-2">
            {books.map((b) => (
              <li key={b.id} className="card flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={`/projects/${b.id}`} className="font-semibold hover:underline">{b.title}</Link>
                <span className="text-muted">{b.print.width} × {b.print.height} mm, {b.inside} Seiten{b.print.cover && " mit Umschlag"}, geändert {b.updated}</span>
                <span className="ml-auto flex gap-2">
                  <Link href={`/projects/${b.id}/preview`} className="btn">Durchblättern</Link>
                  <DeleteProject id={b.id} />
                </span>
              </li>
            ))}
          </ul>
      </main>
      {panel}
    </>
  );
}
