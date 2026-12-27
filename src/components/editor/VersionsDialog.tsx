"use client";
import { useEffect, useState } from "react";
import type { Book } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import { currentBook, loadBook, useEditor } from "./store";
import { Dialog } from "./ui";

type Version = { id: string; reason: string; createdAt: string };
export function VersionsDialog({ onClose }: { onClose: () => void }) {
  const base = `/api/projects/${useEditor((s) => s.project.id)}/versions`;
  const [list, setList] = useState<Version[] | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => { api<{ versions: Version[] }>(base).then((r) => setList(r.versions), (e: Error) => setError(e.message)); }, [base, round]);
  const run = (p: Promise<unknown>, then: () => void) => p.then(then, (e: Error) => setError(e.message));
  return (
    <Dialog title="Versionen" onClose={onClose}>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(api(base, { body: { reason: name.trim() || "Zwischenstand", book: currentBook() } }), () => { setName(""); setRound(round + 1); }); }}>
        <input className="field" placeholder="Name des Zwischenstands" aria-label="Name des Zwischenstands" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary">Festhalten</button>
      </form>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {list?.length === 0 && <p className="text-muted">Noch keine Zwischenstände.</p>}
      <ul className="divide-y divide-line">
        {list?.map((v) => (
          <li key={v.id} className="flex items-center gap-3 py-2">
            <span>{v.reason}<span className="block text-xs text-muted">{new Date(v.createdAt).toLocaleString("de-DE")}</span></span>
            <button className="btn ml-auto" onClick={() => run(api<{ book: Book }>(`${base}/${v.id}`).then((r) => loadBook(r.book)), onClose)}>Wiederherstellen</button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
