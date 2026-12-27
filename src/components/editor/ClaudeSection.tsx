"use client";
import { useEffect, useRef, useState } from "react";
import type { AiEstimate, AiEvent, AiRequest } from "@/lib/ai/schema";
import type { Asset } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import type { Proposal } from "./AutoDialog";
import { addAssets, saveNow, useEditor, type Project } from "./store";

const MODES: { id: AiRequest["mode"]; name: string }[] = [{ id: "book", name: "Ganzes Buch" }, { id: "page", name: "Diese Seite" }, { id: "texts", name: "Nur Texte" }];
const dollars = (v: number) => `${v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

export function ClaudeSection({ busyElsewhere, onProposal }: { busyElsewhere: boolean; onProposal: (p: Proposal) => void }) {
  const project = useEditor((s) => s.project);
  const ready = useEditor((s) => s.aiReady);
  const page = useEditor((s) => s.page);
  const locked = useEditor((s) => s.doc.pages[s.page]?.locked);
  const [mode, setMode] = useState<AiRequest["mode"]>("book");
  const [wish, setWish] = useState("");
  const [guess, setGuess] = useState<AiEstimate | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<{ text: string; done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const base = `/api/projects/${project.id}`;

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (!ready) return;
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
  }, [ready, mode, page, base, project.aiAllowImages, project.aiAllowNames]);

  async function allow(o: Partial<Pick<Project, "aiAllowImages" | "aiAllowNames">>) {
    await api(base, { method: "PATCH", body: o }).then(() => useEditor.setState((s) => ({ project: { ...s.project, ...o } })), (e: Error) => setError(e.message));
  }

  async function run() {
    setError("");
    const c = (abort.current = new AbortController());
    setProgress({ text: "Wird vorbereitet …", done: 0, total: 0 });
    try {
      const { revision, doc } = useEditor.getState();
      const res = await fetch(`${base}/ai/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode, page, wish, revision }), signal: c.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `Fehler ${res.status}`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = "", finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (rest + value).split("\n");
        rest = lines.pop()!;
        for (const line of lines) {
          const e = JSON.parse(line) as AiEvent;
          if (e.type === "progress") setProgress(e);
          else if (e.type === "error") throw new Error(e.message);
          else {
            finished = true;
            const known = useEditor.getState().assets;
            const ids = [...new Set(e.pages.flatMap((p) => p.page.elements.flatMap((x) => (x.type === "photo" && x.assetId && !known[x.assetId] ? [x.assetId] : []))))];
            if (ids.length) addAssets((await api<{ assets: Asset[] }>(`${base}/assets`, { body: { ids }, signal: c.signal })).assets);
            const fresh = new Map(e.pages.map((p) => [p.index, p.page]));
            onProposal({ pages: doc.pages.map((p, i) => fresh.get(i) ?? p), note: `${e.note} Kosten etwa ${dollars(e.cost)}.` });
          }
        }
      }
      if (!finished) throw new Error("Die Verbindung ist abgebrochen. Das Buch bleibt unverändert.");
    } catch (e) {
      setError(c.signal.aborted ? "Abgebrochen. Das Buch bleibt unverändert." : (e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  if (!ready) return (
    <section><h3 className="font-semibold">Mit Claude</h3><p className="mt-1 text-muted">Nicht eingerichtet. Dafür muss auf dem Server ANTHROPIC_API_KEY gesetzt sein.</p></section>
  );
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Mit Claude</h3>
      <fieldset disabled={!!progress} className="space-y-3">
        <div className="flex flex-wrap gap-4" role="radiogroup" aria-label="Umfang">
          {MODES.map((m) => (
            <label key={m.id} className="flex items-center gap-1.5"><input type="radio" name="ai-mode" className="accent-accent" checked={mode === m.id} onChange={() => setMode(m.id)} />{m.name}{m.id === "page" && ` (${page + 1}${locked ? ", gesperrt" : ""})`}</label>
          ))}
        </div>
        <label className="block"><span className="label">Wunsch (optional)</span>
          <textarea className="field" rows={2} maxLength={1000} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="Zum Beispiel: ruhig und großzügig, Kapitel nach Orten" />
        </label>
        <div className="space-y-1.5 rounded-md border border-line p-3">
          <p>An Anthropic gehen immer: Buchtitel, vorhandene Texte, Zeit, Ort, Beschreibung, Schlagworte, Bewertung und Zahl der Gesichter.</p>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={project.aiAllowNames} onChange={(e) => void allow({ aiAllowNames: e.target.checked })} /><span>Personennamen mitsenden. Sonst werden die in Immich bekannten Namen auch aus Texten entfernt.</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={project.aiAllowImages} onChange={(e) => void allow({ aiAllowImages: e.target.checked })} /><span>Fotos mitsenden, verkleinert auf 512 Pixel und ohne EXIF.</span></label>
          <p className="text-xs text-muted">Anthropic speichert Anfragen an dieses Modell 30 Tage. Die Auswahl gilt nur für dieses Buch.</p>
        </div>
      </fieldset>
      {guess && !progress && <p data-testid="ai-estimate">{guess.photos} Fotos{guess.images ? ", mit Bildern" : ", nur Metadaten"}{guess.parts > 1 ? `, ${guess.parts} Abschnitte` : ""}. Geschätzt etwa {dollars(guess.cost)}, höchstens etwa {dollars(guess.maxCost)}.</p>}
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
