"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { setCustomFonts } from "@/lib/fonts/browser";
import { api } from "@/lib/fetcher";
import type { Features, Photo } from "@/lib/immich/types";
import { knownLooks } from "../series";
import { copy, duplicate, layer, nudge, paste, remove } from "./actions";
import { loadAssets } from "./assets";
import { AutoDialog } from "./AutoDialog";
import { Canvas, type ViewOptions } from "./Canvas";
import { ExportDialog } from "./ExportDialog";
import { Inspector } from "./Inspector";
import { PageStrip } from "./PageStrip";
import { PeopleDialog } from "./PeopleDialog";
import { PrintDialog } from "./PrintDialog";
import { ReleasesDialog } from "./ReleasesDialog";
import { SidePanel } from "./SidePanel";
import { SeriesDialog } from "./SeriesDialog";
import { followServer, goTo, init, redo, resolveConflict, saveNow, select, undo, useEditor, type InitProps } from "./store";
import { Dialog, IconButton } from "./ui";
import { VersionsDialog } from "./VersionsDialog";

type Open = "print" | "export" | "auto" | "versions" | "releases" | "people" | "series" | null;
const SAVE = { saved: "Gespeichert", dirty: "Änderungen …", saving: "Speichert …", error: "Nicht gespeichert", conflict: "Konflikt" };

export function Editor(props: InitProps) {
  useState(() => { setCustomFonts(props.fonts); init(props); });
  const router = useRouter();
  const id = props.project.id;
  const title = useEditor((s) => s.project.title);
  const save = useEditor((s) => s.save);
  const saveError = useEditor((s) => s.saveError);
  const doc = useEditor((s) => s.doc);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const [view, setView] = useState<ViewOptions>({ guides: true, bleed: true, snap: true, zoom: 1 });
  const [open, setOpen] = useState<Open>(null);
  const [photos, setPhotos] = useState({ loading: true, error: "" });
  const textRef = useRef<HTMLTextAreaElement>(null);
  const editText = () => { textRef.current?.focus(); textRef.current?.select(); };

  const albumId = props.project.albumId;
  const hasBlocked = props.project.blockedPeople.length > 0;
  const measurable = !props.project.series.off;
  const albumPhotos = useEditor((s) => s.photos);
  // Für die Markierungen in der Fotoleiste; gemessen wird hier nichts Neues.
  useEffect(() => {
    if (!albumId || !albumPhotos.length) return;
    void (async () => {
      const marks = hasBlocked || (measurable && Object.keys(await knownLooks(albumId, albumPhotos.map((p) => p.id))).length > 0);
      if (marks) await loadAssets({ measure: false });
    })().catch(() => {});
  }, [albumId, albumPhotos, hasBlocked, measurable]);
  useEffect(() => {
    if (!albumId) return;
    const stop = new AbortController();
    Promise.all([api<{ photos: Photo[] }>(`/api/albums/${albumId}`, { signal: stop.signal }), api<{ features: Features }>("/api/albums", { signal: stop.signal })]).then(
      ([a, b]) => { useEditor.setState({ photos: a.photos, features: b.features }); setPhotos({ loading: false, error: "" }); },
      (e: Error) => { if (e.name !== "AbortError") setPhotos({ loading: false, error: e.message }); },
    );
    return () => stop.abort();
  }, [albumId]);

  useEffect(() => {
    if (save !== "dirty") return;
    const t = setTimeout(() => void saveNow(), 1000);
    return () => clearTimeout(t);
  }, [save, doc]);
  useEffect(() => {
    if (save !== "error") return;
    const t = setTimeout(() => void saveNow(), 10_000);
    return () => clearTimeout(t);
  }, [save, saveError]);
  // Agenten ändern Bücher, während der Editor offen ist. Bei offenem Dialog wartet der neue Stand.
  useEffect(() => {
    if (open) return;
    const look = () => { if (document.visibilityState === "visible") void followServer(); };
    const t = setInterval(look, 5000);
    window.addEventListener("focus", look);
    return () => { clearInterval(t); window.removeEventListener("focus", look); };
  }, [open]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") void saveNow(); };
    const leave = (e: BeforeUnloadEvent) => { if (useEditor.getState().save !== "saved") e.preventDefault(); };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leave);
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("beforeunload", leave); void saveNow(); };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input:not([type=checkbox]), textarea, select, dialog")) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const els = s.doc.pages[s.page].elements;
      const run = (fn: () => void) => { e.preventDefault(); fn(); };
      if (mod && k === "z") return run(e.shiftKey ? redo : undo);
      if (mod && k === "y") return run(redo);
      if (mod && k === "s") return run(() => void saveNow());
      if (mod && k === "a") return run(() => select(els.map((x) => x.id)));
      if (mod && k === "v") return run(() => paste());
      if (k === "pageup") return run(() => goTo(s.page - (s.page % 2 ? 2 : 1)));
      if (k === "pagedown") return run(() => goTo(s.page + (s.page % 2 ? 2 : 1)));
      if (k === "escape") return run(() => (s.cropping ? useEditor.setState({ cropping: null }) : select([])));
      if (k === "tab" && els.length && !t.closest("button, a, summary, input")) return run(() => { const i = els.findIndex((x) => x.id === s.selection[0]); select([els[(i + (e.shiftKey ? -1 : 1) + els.length) % els.length].id]); });
      if (!s.selection.length) return;
      if (mod && k === "c") return run(copy);
      if (mod && k === "x") return run(() => { copy(); remove(); });
      if (mod && k === "d") return run(duplicate);
      if (k === "delete" || k === "backspace") return run(remove);
      if (e.key === "]") return run(() => layer("forward"));
      if (e.key === "[") return run(() => layer("backward"));
      if (k === "enter" && !t.closest("button, a, summary")) return run(editText);
      const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      const move = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
      if (move) run(() => nudge(move[0], move[1]));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const toggle = (k: "guides" | "bleed" | "snap", label: string) => <button className="btn" aria-pressed={view[k]} onClick={() => setView((v) => ({ ...v, [k]: !v[k] }))}>{label}</button>;
  return (
    <div className="flex h-screen min-w-[64rem] flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-panel px-2 py-2">
        <Link href="/" className="btn">Bücher</Link>
        <Title value={title} />
        <span role="status" className={`mr-2 whitespace-nowrap ${save === "error" || save === "conflict" ? "text-danger" : "text-muted"}`} title={saveError} data-testid="save">{SAVE[save]}</span>
        <IconButton icon="undo" label="Rückgängig" disabled={!canUndo} onClick={undo} />
        <IconButton icon="redo" label="Wiederholen" disabled={!canRedo} onClick={redo} />
        <span className="mr-auto" />
        {toggle("guides", "Linien")}
        {toggle("bleed", "Beschnitt")}
        {toggle("snap", "Einrasten")}
        <select className="field w-28" aria-label="Zoom" value={view.zoom} onChange={(e) => setView((v) => ({ ...v, zoom: Number(e.target.value) }))}>
          {[1, 1.5, 2, 3, 4].map((z) => <option key={z} value={z}>{z === 1 ? "Einpassen" : `${z * 100} %`}</option>)}
        </select>
        <button className="btn" onClick={() => setOpen("versions")}>Versionen</button>
        <button className="btn" onClick={() => setOpen("people")}>Personen</button>
        <button className="btn" onClick={() => setOpen("series")}>Serien</button>
        <button className="btn" onClick={() => setOpen("releases")}>Freigaben</button>
        <button className="btn" onClick={() => setOpen("print")}>Druck</button>
        {/* Erst speichern, damit die Vorschau den letzten Stand zeigt */}
        <button className="btn" onClick={() => void saveNow().then(() => router.push(`/projects/${id}/preview`))}>3D-Vorschau</button>
        <button className="btn" onClick={() => setOpen("auto")}>Anordnen</button>
        <button className="btn btn-primary" onClick={() => setOpen("export")}>Export</button>
      </header>
      <div className="flex min-h-0 flex-1">
        <SidePanel loading={photos.loading && !!albumId} error={photos.error} />
        <Canvas view={view} onEditText={editText} />
        <Inspector textRef={textRef} />
      </div>
      <PageStrip />
      {open === "print" && <PrintDialog onClose={() => setOpen(null)} onCheck={() => setOpen("export")} />}
      {open === "export" && <ExportDialog onClose={() => setOpen(null)} />}
      {open === "auto" && <AutoDialog onClose={() => setOpen(null)} />}
      {open === "versions" && <VersionsDialog onClose={() => setOpen(null)} />}
      {open === "releases" && <ReleasesDialog onClose={() => setOpen(null)} />}
      {open === "people" && <PeopleDialog onClose={() => setOpen(null)} />}
      {open === "series" && <SeriesDialog onClose={() => setOpen(null)} />}
      {save === "conflict" && <Conflict />}
    </div>
  );
}

function Title({ value }: { value: string }) {
  const project = useEditor((s) => s.project);
  const [draft, setDraft] = useState<string | null>(null);
  async function apply() {
    const title = draft?.trim();
    setDraft(null);
    if (!title || title === value) return;
    await api(`/api/projects/${project.id}`, { method: "PATCH", body: { title } }).then(() => useEditor.setState({ project: { ...project, title } }), () => {});
  }
  return <input className="w-36 rounded-md border border-transparent px-2 py-1.5 font-semibold hover:border-line" aria-label="Titel" maxLength={120} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={() => void apply()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setDraft(null); }} />;
}

function Conflict() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = (k: "mine" | "theirs") => { setBusy(true); resolveConflict(k).catch((e: Error) => setError(e.message)).finally(() => setBusy(false)); };
  return (
    <Dialog title="Das Buch wurde woanders geändert" onClose={() => {}}>
      <p className="mb-4">In einem anderen Fenster oder durch einen Agenten wurde inzwischen gespeichert. Wähle, womit du weiterarbeitest. Der andere Stand bleibt unter „Versionen“ erhalten.</p>
      {error && <p role="alert" className="mb-3 text-danger">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy} onClick={() => pick("theirs")}>Gespeicherten Stand laden</button>
        <button className="btn" disabled={busy} onClick={() => pick("mine")}>Meinen Stand behalten</button>
      </div>
    </Dialog>
  );
}
