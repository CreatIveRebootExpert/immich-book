"use client";
import { useEffect, useRef, useState } from "react";
import type { AiEstimate, AiRequest } from "@/lib/ai/schema";
import type { Asset } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import type { Variety } from "@/lib/layout/rhythm";
import { dollars, runClaude } from "../claude";
import type { Proposal } from "./AutoDialog";
import { ReleaseBoxes } from "./ReleasesDialog";
import { addAssets, saveNow, useEditor } from "./store";

const MODES: { id: AiRequest["mode"]; name: string }[] = [{ id: "chapters", name: "Sparsam (nur Kapiteltexte)" }, { id: "book", name: "Ganzes Buch" }, { id: "page", name: "Diese Seite" }, { id: "texts", name: "Nur Texte" }];

export function ClaudeSection({ busyElsewhere, variety, onProposal }: { busyElsewhere: boolean; variety: Variety; onProposal: (p: Proposal) => void }) {
  const project = useEditor((s) => s.project);
  const page = useEditor((s) => s.page);
  const locked = useEditor((s) => s.doc.pages[s.page]?.locked);
  const [mode, setMode] = useState<AiRequest["mode"]>("chapters");
  const [wish, setWish] = useState("");
  const [guess, setGuess] = useState<AiEstimate | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<{ text: string; done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const base = `/api/projects/${project.id}`;

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    const c = new AbortController();
    void (async () => {
      setGuess(null);
      setError("");
      await saveNow();
      const s = useEditor.getState();
      if (c.signal.aborted) return;
      if (s.save !== "saved") return setError("Das Buch konnte nicht gespeichert werden.");
      await api<AiEstimate>(`${base}/ai/estimate`, { body: { mode, page, revision: s.revision }, signal: c.signal }).then(setGuess, (e: Error) => { if (!c.signal.aborted) setError(e.message); });
    })();
    return () => c.abort();
  }, [mode, page, base, project.aiAllowImages, project.aiAllowNames]);

  async function run() {
    setError("");
    const c = (abort.current = new AbortController());
    setProgress({ text: "Wird vorbereitet …", done: 0, total: 0 });
    try {
      const { revision, doc } = useEditor.getState();
      const e = await runClaude(project.id, { mode, page, wish, revision, variety }, c.signal, setProgress);
      const known = useEditor.getState().assets;
      const ids = [...new Set(e.pages.flatMap((p) => p.page.elements.flatMap((x) => (x.type === "photo" && x.assetId && !known[x.assetId] ? [x.assetId] : []))))];
      if (ids.length) addAssets((await api<{ assets: Asset[] }>(`${base}/assets`, { body: { ids }, signal: c.signal })).assets);
      const fresh = new Map(e.pages.map((p) => [p.index, p.page]));
      onProposal({ pages: doc.pages.map((p, i) => fresh.get(i) ?? p), note: `${e.note} Kosten etwa ${dollars(e.cost)}.` });
    } catch (e) {
      setError(c.signal.aborted ? "Abgebrochen. Das Buch bleibt unverändert." : (e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Mit Claude</h3>
      <fieldset disabled={!!progress} className="space-y-3">
        <div className="flex flex-wrap gap-4" role="radiogroup" aria-label="Umfang">
          {MODES.map((m) => (
            <label key={m.id} className="flex items-center gap-1.5"><input type="radio" name="ai-mode" className="accent-accent" checked={mode === m.id} onChange={() => setMode(m.id)} />{m.name}{m.id === "page" && ` (${page + 1}${locked ? ", gesperrt" : ""})`}</label>
          ))}
        </div>
        <label className="block"><span className="label">{mode === "chapters" ? "Anlass oder Wunsch zu den Texten (optional)" : "Wunsch (optional)"}</span>
          <textarea className="field" rows={2} maxLength={1000} value={wish} onChange={(e) => setWish(e.target.value)} placeholder={mode === "chapters" ? "Zum Beispiel: unsere erste Reise mit dem Zelt, locker erzählt" : "Zum Beispiel: ruhig und großzügig, Kapitel nach Orten"} />
        </label>
        <div className="space-y-1.5 rounded-md border border-line p-3">
          {mode === "chapters"
            ? <p>Die App ordnet selbst an, Claude schreibt nur die Kapiteltexte. An Anthropic gehen Buchtitel und je Kapitel Zeitraum, Orte, Fotozahl, einige Beschreibungen und Schlagworte, nie Fotos.</p>
            : <p>An Anthropic gehen immer: Buchtitel, vorhandene Texte, Zeit, Ort, Beschreibung, Schlagworte, Bewertung und Zahl der Gesichter.</p>}
          <ReleaseBoxes images={mode !== "chapters"} />
          <p className="text-xs text-muted">Anthropic speichert Anfragen an dieses Modell 30 Tage. Die Auswahl gilt nur für dieses Buch, dort auch für Agenten.</p>
        </div>
      </fieldset>
      {guess && !progress && <p data-testid="ai-estimate">{guess.photos} Fotos{guess.chapters ? ` in ${guess.chapters} Kapiteln` : ""}{guess.images ? ", mit Bildern" : ", nur Metadaten"}{guess.parts > 1 ? `, ${guess.parts} Abschnitte` : ""}. Geschätzt etwa {dollars(guess.cost)}, höchstens etwa {dollars(guess.maxCost)}.</p>}
      {progress ? (
        <div className="space-y-2" role="status">
          <p>{progress.text}{progress.done ? ` ${progress.done} von ${progress.total}` : ""}</p>
          <progress className="w-full accent-accent" max={progress.total || 1} value={progress.done || undefined} aria-label="Fortschritt" />
          <button className="btn" onClick={() => abort.current?.abort()}>Abbrechen</button>
        </div>
      ) : (
        <button className="btn btn-primary" disabled={!guess || busyElsewhere} onClick={() => void run()}>Vorschlag von Claude holen</button>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </section>
  );
}
