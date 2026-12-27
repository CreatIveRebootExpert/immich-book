"use client";
import { pageLabel, spineText } from "@/lib/book/cover";
import { useEffect, useState } from "react";
import { preflight, type Issue } from "@/lib/export/preflight";
import { textsOf } from "@/lib/book/parts";
import { api } from "@/lib/fetcher";
import { browserMetrics, ensureFonts } from "@/lib/fonts/browser";
import { currentBook, saveNow, useEditor } from "./store";
import { Dialog } from "./ui";

type Job = { id: string; status: "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED"; progress: number; message: string | null; createdAt: string; size: number | null };
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const print = useEditor((s) => s.doc.print);
  const icc = useEditor((s) => s.icc.find((i) => i.id === s.doc.print.iccProfileId)?.name);
  const base = `/api/projects/${project.id}/exports`;
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [layout, setLayout] = useState<"pages" | "spreads">("pages");
  const [part, setPart] = useState<"all" | "cover" | "inside">("all");
  const [marks, setMarks] = useState(false);
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const running = jobs.some((j) => j.status === "QUEUED" || j.status === "RUNNING");

  useEffect(() => {
    let live = true;
    const book = currentBook();
    const texts = [...book.pages.flatMap((p) => p.elements.flatMap(textsOf)), ...[spineText(book.print, book.style)].filter((t) => t !== null)];
    void ensureFonts(texts).then(() => { if (live) setIssues(preflight(book, browserMetrics)); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const load = () => api<{ jobs: Job[] }>(base).then((r) => setJobs(r.jobs), (e: Error) => setError(e.message));
    void load();
    if (!running) return;
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [base, running, round]);

  async function start() {
    setError("");
    await saveNow();
    if (useEditor.getState().save !== "saved") return setError("Das Buch konnte nicht gespeichert werden.");
    await api(base, { body: { layout, marks, part } }).then(() => setRound((r) => r + 1), (e: Error) => setError(e.message));
  }
  function jump(i: Issue) {
    useEditor.setState({ page: i.page ?? 0, selection: i.elementId ? [i.elementId] : [], cropping: null });
    onClose();
  }
  const errors = issues?.filter((i) => i.level === "error") ?? [];
  const blocked = print.colorMode === "cmyk" && !print.iccProfileId;
  return (
    <Dialog title="Prüfen und exportieren" onClose={onClose} wide>
      <div className="grid gap-6 md:grid-cols-2">
        <section>
          <h3 className="mb-2 font-semibold">Druckprüfung</h3>
          {!issues && <p className="text-muted">Prüfe …</p>}
          {issues?.length === 0 && <p className="text-accent">Keine Auffälligkeiten.</p>}
          {!!issues?.length && <p className="mb-2">{errors.length} Fehler, {issues.length - errors.length} Hinweise</p>}
          <ul className="max-h-[50vh] space-y-1 overflow-y-auto" data-testid="issues">
            {issues?.map((i, n) => (
              <li key={n}><button disabled={i.page === null} data-code={i.code} className="w-full cursor-pointer rounded-md border border-line px-2.5 py-1.5 text-left hover:border-muted disabled:cursor-default" onClick={() => jump(i)}>
                <b className={i.level === "error" ? "text-danger" : "text-warn"}>{i.level === "error" ? "Fehler" : "Hinweis"}{i.page !== null && `, ${pageLabel(print, i.page)}`}</b> {i.message}
              </button></li>
            ))}
          </ul>
        </section>
        <section className="space-y-3">
          <h3 className="font-semibold">PDF erzeugen</h3>
          <p className="text-muted">{print.width} × {print.height} mm, {print.bleed} mm Beschnitt{print.cover && `, Umschlag ${(2 * print.cover.width + print.cover.spine).toLocaleString("de-DE")} × ${print.cover.height} mm mit ${print.cover.bleed} mm Beschnitt`}, {print.targetDpi} dpi, {print.colorMode === "cmyk" ? `CMYK (${icc ?? "kein Profil"})` : "sRGB"}. Änderbar unter „Druck“.</p>
          <label className="block"><span className="label">Seitenaufbau</span>
            <select className="field" value={layout} onChange={(e) => setLayout(e.target.value as typeof layout)}><option value="pages">Einzelseiten</option><option value="spreads">Doppelseiten</option></select>
          </label>
          {print.cover && <label className="block"><span className="label">Umfang</span>
            <select className="field" value={part} onChange={(e) => setPart(e.target.value as typeof part)}><option value="all">Umschlag und Innenteil in einer Datei</option><option value="cover">Nur Umschlag</option><option value="inside">Nur Innenteil</option></select>
          </label>}
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={marks} onChange={(e) => setMarks(e.target.checked)} />Schnittmarken</label>
          {errors.length > 0 && <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={accept} onChange={(e) => setAccept(e.target.checked)} />Trotz {errors.length} Fehlern exportieren</label>}
          <button className="btn btn-primary w-full" disabled={!issues || running || blocked || (errors.length > 0 && !accept)} onClick={() => void start()}>Export starten</button>
          {error && <p role="alert" className="text-danger">{error}</p>}
          <ul className="divide-y divide-line">
            {jobs.map((j) => {
              const active = j.status === "QUEUED" || j.status === "RUNNING";
              return (
                <li key={j.id} className="py-2" data-status={j.status}>
                  <div className="flex items-center gap-2">
                    <span>{new Date(j.createdAt).toLocaleString("de-DE")}</span>
                    <span className="ml-auto flex gap-2">
                      {j.status === "DONE" && <a className="btn" href={`${base}/${j.id}/file`} download>PDF laden{j.size ? ` (${(j.size / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB)` : ""}</a>}
                      <button className="btn" onClick={() => api(`${base}/${j.id}`, { method: "DELETE" }).then(() => setRound((r) => r + 1), (e: Error) => setError(e.message))}>{active ? "Abbrechen" : "Entfernen"}</button>
                    </span>
                  </div>
                  {active && <progress className="mt-1 w-full accent-accent" max={100} value={j.progress} aria-label="Fortschritt" />}
                  {j.message && <p className={j.status === "FAILED" ? "text-danger" : "text-muted"}>{j.message}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}
