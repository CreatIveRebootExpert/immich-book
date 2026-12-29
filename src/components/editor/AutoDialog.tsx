"use client";
import { pageLabel } from "@/lib/book/cover";
import { useState } from "react";
import { pageSide, coverPages, facingIndex, pagePrint } from "@/lib/book/geometry";
import { outOfSeries } from "@/lib/book/series";
import type { Page } from "@/lib/book/types";
import { styleFonts } from "@/lib/design/apply";
import { browserMetrics, ensureFonts } from "@/lib/fonts/browser";
import { arrangeBook, suggestPages, type Variety } from "@/lib/layout/chapters";
import { VARIETIES } from "@/lib/layout/rhythm";
import { MiniPage } from "../render/PageLayer";
import { loadAssets } from "./assets";
import { ClaudeSection } from "./ClaudeSection";
import { saveSeries } from "./SeriesDialog";
import { change, makeId, select, useEditor } from "./store";
import { Dialog } from "./ui";

export type Proposal = { pages: Page[]; note: string; more?: { pages: number; run: () => void } };
export function AutoDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const ready = useEditor((s) => s.aiReady);
  const doc = useEditor((s) => s.doc);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [chapters, setChapters] = useState(true);
  const [variety, setVariety] = useState<Variety>("varied");

  /** `inner` verlängert das Buch vor dem Anordnen auf so viele Innenseiten. */
  async function rules(inner?: number) {
    setBusy("Fotos und Gesichter werden gelesen …");
    setError("");
    try {
      const { assets } = await loadAssets({ measure: true, onProgress: setBusy });
      await ensureFonts(styleFonts(doc.style));
      const have = doc.pages.length - (doc.print.cover ? 2 : 0);
      const added = Array.from({ length: Math.max(0, (inner ?? have) - have) }, (): Page => ({ id: makeId(), background: { type: "color", color: doc.style.colors.paper }, elements: [], locked: false }));
      const r = arrangeBook({ pages: [...doc.pages, ...added], photos: assets, print: doc.print, style: doc.style, title: project.title, makeId, chapters, variety, metrics: browserMetrics });
      const left = r.omitted ? `${r.omitted} Fotos bleiben außen vor: Serienbilder und Aufnahmen, für die kein Platz war.` : "Alle Fotos sind untergebracht.";
      const series = assets.filter(outOfSeries).length;
      const wanted = suggestPages(assets, variety, 3.5, doc.print.pageMultiple, chapters);
      const more = variety !== "calm" && wanted > have + added.length ? { pages: wanted, run: () => void rules(wanted) } : undefined;
      setProposal({ pages: r.pages, note: `${r.chapters.length ? `${r.chapters.length} Kapitel. ` : ""}${left}${series ? ` ${series} schwächere Fotos aus Serien sind aussortiert.` : ""}${added.length ? ` ${added.length} Seiten ergänzt.` : ""}`, more });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  if (proposal) return <ProposalView proposal={proposal} busy={!!busy} onBack={() => setProposal(null)} onClose={onClose} />;
  return (
    <Dialog title="Automatisch anordnen" onClose={onClose}>
      <fieldset className="mb-4 space-y-1" disabled={!!busy}>
        <legend className="label">Wie abwechslungsreich?</legend>
        {VARIETIES.map((v) => (
          <label key={v.id} className="flex items-start gap-2"><input type="radio" name="variety" className="mt-1 accent-accent" checked={variety === v.id} onChange={() => setVariety(v.id)} /><span>{v.name} <span className="text-muted">{v.hint}</span></span></label>
        ))}
      </fieldset>
      <section className="space-y-3">
        <h3 className="font-semibold">Ohne KI</h3>
        <p className="text-muted">Verteilt alle Fotos des Albums nach Aufnahmezeit auf {doc.pages.length - coverPages(doc.print)} Seiten{doc.print.cover && " und den Titel"}. Gesperrte Seiten bleiben unverändert.</p>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={chapters} disabled={!!busy} onChange={(e) => setChapters(e.target.checked)} /><span>Kapitelseiten mit Datum und Ort, wo eine lange Pause oder ein Ortswechsel liegt</span></label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={!project.series.off} disabled={!!busy} onChange={(e) => void saveSeries({ ...project.series, off: !e.target.checked }).catch((x: Error) => setError(x.message))} /><span>Aus Serien nur das beste Foto. Unter „Serien“ kannst du anders wählen.</span></label>
        <button className="btn btn-primary" disabled={!!busy} onClick={() => void rules()}>{busy || "Ganzes Buch anordnen"}</button>
      </section>
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
      {ready && <><hr className="my-5 border-line" /><ClaudeSection busyElsewhere={!!busy} variety={variety} onProposal={setProposal} /></>}
    </Dialog>
  );
}

export function ProposalView({ proposal, busy, onBack, onClose }: { proposal: Proposal; busy?: boolean; onBack: () => void; onClose: () => void }) {
  const doc = useEditor((s) => s.doc);
  const assets = useEditor((s) => s.assets);
  const changed = proposal.pages.map((p, i) => ({ p, i })).filter(({ p, i }) => p !== doc.pages[i]);
  const facing = (i: number) => proposal.pages[facingIndex(proposal.pages.length, i, !!doc.print.cover) ?? -1];
  return (
    <Dialog title="Vorschlag" onClose={onClose} wide>
      <p className="mb-3">{proposal.note}</p>
      {proposal.more && (
        <p className="mb-3 flex flex-wrap items-center gap-2">Damit alle Fotos Platz für große Bilder haben, wären etwa {proposal.more.pages} Seiten gut.
          <button className="btn" disabled={busy} onClick={proposal.more.run}>{busy ? "Ordne an …" : `Mit ${proposal.more.pages} Seiten anordnen`}</button>
        </p>
      )}
      <ul className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3" data-testid="proposal">
        {changed.map(({ p, i }) => <li key={p.id}><div className="overflow-hidden rounded border border-line"><div className="w-full"><MiniPage page={p} facing={facing(i)} side={pageSide(i)} print={pagePrint(doc.print, i)} assets={assets} scope="v" /></div></div><span className="text-xs text-muted">{pageLabel(doc.print, i)}</span></li>)}
      </ul>
      <div className="sticky bottom-0 flex gap-2 bg-panel py-2">
        <button className="btn btn-primary" onClick={() => { change((d) => { d.pages = proposal.pages; }); select([]); onClose(); }}>Übernehmen</button>
        <button className="btn" onClick={onBack}>Verwerfen</button>
      </div>
    </Dialog>
  );
}
