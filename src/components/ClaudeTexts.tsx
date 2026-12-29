"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AiEstimate, AiRequest, AiResult } from "@/lib/ai/schema";
import type { Setup } from "@/lib/book/setup";
import type { Asset, Book } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import { dollars, runClaude, type AiProgress } from "./claude";

/** Letzter Schritt des Assistenten: Das Buch ist angelegt, Claude ersetzt auf Wunsch die Kapiteltexte. */
export function ClaudeTexts({ id, setup, wish }: { id: string; setup: Setup; wish: string }) {
  const router = useRouter();
  const [guess, setGuess] = useState<AiEstimate | null>(null);
  const [progress, setProgress] = useState<AiProgress | null>(null);
  const [result, setResult] = useState<AiResult | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const base = `/api/projects/${id}`;
  const request: Partial<AiRequest> = { mode: "chapters", revision: 1, wish, setup };
  const body = JSON.stringify(request);
  const open = () => router.push(`/projects/${id}`);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    const c = new AbortController();
    api<AiEstimate>(`${base}/ai/estimate`, { body: JSON.parse(body), signal: c.signal }).then(setGuess, (e: Error) => { if (!c.signal.aborted) setError(e.message); });
    return () => c.abort();
  }, [base, body]);

  async function run() {
    setError("");
    const c = (abort.current = new AbortController());
    setProgress({ type: "progress", text: "Wird vorbereitet …", done: 0, total: 0 });
    try {
      setResult(await runClaude(id, request, c.signal, setProgress));
    } catch (e) {
      setError(c.signal.aborted ? "Abgebrochen. Das Buch bleibt unverändert." : (e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  async function accept() {
    setSaving(true);
    setError("");
    try {
      const { revision, book } = await api<{ revision: number; book: Book }>(base);
      for (const p of result!.pages) book.pages[p.index] = p.page;
      const missing = [...new Set(book.pages.flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" && e.assetId && !book.assets[e.assetId] ? [e.assetId] : []))))];
      if (missing.length) for (const a of (await api<{ assets: Asset[] }>(`${base}/assets`, { body: { ids: missing } })).assets) book.assets[a.id] = a;
      await api(base, { method: "PUT", body: { revision, book } });
      open();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  const texts = (result?.pages ?? []).flatMap(({ index, page }) => {
    const of = (role: string) => page.elements.flatMap((e) => (e.type === "text" && e.role === role ? [e.text] : [])).join(" ");
    return of("body") ? [{ index, title: of("title"), body: of("body") }] : [];
  });

  return (
    <section className="card max-w-2xl space-y-4 p-5">
      <h2 className="text-lg font-semibold">Das Buch ist angelegt. Kapiteltexte von Claude?</h2>
      {result ? (
        <>
          <p>{result.note} Kosten etwa {dollars(result.cost)}.</p>
          <ul className="space-y-3" data-testid="chapter-texts">
            {texts.map((t) => <li key={t.index}><b className="block">{t.title}</b>{t.body}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={saving} onClick={() => void accept()}>Texte übernehmen und Buch öffnen</button>
            <button className="btn" disabled={saving} onClick={open}>Verwerfen und Buch öffnen</button>
          </div>
        </>
      ) : (
        <>
          {guess && <p data-testid="ai-estimate">{guess.chapters} Kapitel, nur Metadaten. Geschätzt etwa {dollars(guess.cost)}, höchstens etwa {dollars(guess.maxCost)}.</p>}
          {progress ? (
            <div className="space-y-2" role="status">
              <p>{progress.text}{progress.done ? ` ${progress.done} von ${progress.total}` : ""}</p>
              <progress className="w-full accent-accent" max={progress.total || 1} value={progress.done || undefined} aria-label="Fortschritt" />
              <button className="btn" onClick={() => abort.current?.abort()}>Abbrechen</button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" disabled={!guess} onClick={() => void run()}>Texte von Claude holen</button>
              <button className="btn" onClick={open}>Ohne Claude öffnen</button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </section>
  );
}
