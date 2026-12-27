"use client";
import { pageLabel } from "@/lib/book/cover";
import { useState } from "react";
import { pageSide, coverPages, pagePrint } from "@/lib/book/geometry";
import type { Asset, Page } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import { autoLayout } from "@/lib/layout/solver";
import { MiniPage } from "./PageStrip";
import { ClaudeSection } from "./ClaudeSection";
import { addAssets, change, makeId, select, useEditor } from "./store";
import { Dialog } from "./ui";

export type Proposal = { pages: Page[]; note: string };
export function AutoDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const ready = useEditor((s) => s.aiReady);
  const doc = useEditor((s) => s.doc);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);

  async function rules() {
    setBusy("Fotos und Gesichter werden gelesen …");
    setError("");
    try {
      const { assets } = await api<{ assets: Asset[] }>(`/api/projects/${project.id}/assets`, { body: {} });
      addAssets(assets);
      const r = autoLayout({ pages: doc.pages, photos: assets, print: doc.print, style: doc.style, title: project.title, makeId });
      setProposal({ pages: r.pages, note: r.omitted ? `${r.omitted} Fotos bleiben außen vor: Serienbilder und Aufnahmen, für die kein Platz war.` : "Alle Fotos sind untergebracht." });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  if (proposal) return <ProposalView proposal={proposal} onBack={() => setProposal(null)} onClose={onClose} />;
  return (
    <Dialog title="Automatisch anordnen" onClose={onClose}>
      <section className="space-y-3">
        <h3 className="font-semibold">Ohne KI</h3>
        <p className="text-muted">Verteilt alle Fotos des Albums nach Aufnahmezeit auf {doc.pages.length - coverPages(doc.print)} Seiten{doc.print.cover && " und den Titel"}. Gesperrte Seiten bleiben unverändert.</p>
        <button className="btn btn-primary" disabled={!!busy} onClick={() => void rules()}>{busy || "Ganzes Buch anordnen"}</button>
      </section>
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
      {ready && <><hr className="my-5 border-line" /><ClaudeSection busyElsewhere={!!busy} onProposal={setProposal} /></>}
    </Dialog>
  );
}

export function ProposalView({ proposal, onBack, onClose }: { proposal: Proposal; onBack: () => void; onClose: () => void }) {
  const doc = useEditor((s) => s.doc);
  const assets = useEditor((s) => s.assets);
  const changed = proposal.pages.map((p, i) => ({ p, i })).filter(({ p, i }) => p !== doc.pages[i]);
  return (
    <Dialog title="Vorschlag" onClose={onClose} wide>
      <p className="mb-3">{proposal.note}</p>
      <ul className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3" data-testid="proposal">
        {changed.map(({ p, i }) => <li key={p.id}><div className="overflow-hidden rounded border border-line"><div className="w-full"><MiniPage page={p} side={pageSide(i)} print={pagePrint(doc.print, i)} assets={assets} scope="v" /></div></div><span className="text-xs text-muted">{pageLabel(doc.print, i)}</span></li>)}
      </ul>
      <div className="sticky bottom-0 flex gap-2 bg-panel py-2">
        <button className="btn btn-primary" onClick={() => { change((d) => { d.pages = proposal.pages; }); select([]); onClose(); }}>Übernehmen</button>
        <button className="btn" onClick={onBack}>Verwerfen</button>
      </div>
    </Dialog>
  );
}
