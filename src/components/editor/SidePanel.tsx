"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { leftOut } from "@/lib/book/blocked";
import { outOfSeries } from "@/lib/book/series";
import { BACKGROUNDS, DEFAULT_PRINT } from "@/lib/book/presets";
import type { Background } from "@/lib/book/types";
import { api } from "@/lib/fetcher";
import type { Photo } from "@/lib/immich/types";
import { slots, TEMPLATES, type Template } from "@/lib/layout/templates";
import { backgroundNodes } from "@/lib/render/page";
import { FALLBACK } from "@/lib/render/text";
import { imageUrl } from "../render/PageLayer";
import { toReact } from "../render/react";
import { applyTemplateToPage, placePhoto, setBackground } from "./actions";
import { DRAG_TYPE } from "./Canvas";
import { PhotoDialog } from "./PhotoDialog";
import { rememberAsset, selected, useEditor } from "./store";
import { DesignPanel, DesignList } from "./DesignPanel";
import { Color, Slider } from "./ui";

const TABS = ["Fotos", "Vorlagen", "Hintergrund", "Gestaltung"] as const;

export function SidePanel({ loading, error }: { loading: boolean; error: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Fotos");
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-line bg-panel" aria-label="Material">
      <div role="tablist" className="flex border-b border-line">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={`flex-auto cursor-pointer px-1 py-2.5 text-[13px] font-medium ${t === tab ? "border-b-2 border-accent text-accent" : "text-muted"}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === "Fotos" && <Photos loading={loading} error={error} />}
        {tab === "Vorlagen" && <Templates />}
        {tab === "Hintergrund" && <Backgrounds />}
        {tab === "Gestaltung" && <DesignPanel />}
      </div>
    </aside>
  );
}

function Photos({ loading, error }: { loading: boolean; error: string }) {
  const photos = useEditor((s) => s.photos);
  const features = useEditor((s) => s.features);
  const albumId = useEditor((s) => s.project.albumId);
  const pages = useEditor((s) => s.doc.pages);
  const assets = useEditor((s) => s.assets);
  const [text, setText] = useState("");
  const [only, setOnly] = useState<"all" | "unused" | "favorite">("all");
  const [hits, setHits] = useState<{ label: string; ids: string[] } | null>(null);
  const [state, setState] = useState("");
  const [detail, setDetail] = useState<Photo | null>(null);
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pages) for (const e of p.elements) if (e.type === "photo" && e.assetId) m.set(e.assetId, (m.get(e.assetId) ?? 0) + 1);
    return m;
  }, [pages]);

  const q = text.trim().toLowerCase();
  const byId = new Map(photos.map((p) => [p.id, p]));
  let list = hits ? hits.ids.flatMap((id) => byId.get(id) ?? []) : photos.filter((p) => !q || [p.name, p.place, p.description, ...p.people, ...p.tags].some((v) => v?.toLowerCase().includes(q)));
  if (only === "unused") list = list.filter((p) => !used.has(p.id));
  if (only === "favorite") list = list.filter((p) => p.favorite);

  async function search(query: Record<string, string>, label: string) {
    setState("Suche …");
    try {
      const r = await api<{ photos: Photo[] }>(`/api/search?${new URLSearchParams({ album: albumId!, ...query })}`);
      setHits({ label, ids: r.photos.map((p) => p.id) });
      setState("");
    } catch (e) {
      setState((e as Error).message);
    }
  }
  return (
    <div className="space-y-2.5">
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (features?.smartSearch && q) void search({ query: text.trim() }, `„${text.trim()}“`); }}>
        <input className="field" placeholder={features?.smartSearch ? "Name, Ort, Person, Motiv" : "Name, Ort, Person"} aria-label="Fotos suchen" value={text} onChange={(e) => { setText(e.target.value); setHits(null); }} />
        {features?.smartSearch && <button className="btn" title="Bildinhalte mit Immich durchsuchen" disabled={!q}>Motiv</button>}
      </form>
      <select className="field" aria-label="Filter" value={only} onChange={(e) => setOnly(e.target.value as typeof only)}>
        <option value="all">Alle Fotos</option>
        <option value="unused">Noch nicht verwendet</option>
        <option value="favorite">Favoriten</option>
      </select>
      {hits && <p className="flex items-center gap-2 text-muted">Treffer für {hits.label}<button className="btn ml-auto" onClick={() => setHits(null)}>Zurücksetzen</button></p>}
      {(state || error) && <p role="alert" className="text-danger">{state || error}</p>}
      {loading && <p className="text-muted">Fotos werden geladen …</p>}
      {!loading && !error && <p className="text-muted" data-testid="photo-count">{list.length} von {photos.length} Fotos</p>}
      <ul className="grid grid-cols-2 gap-1.5">
        {list.map((p, i) => (
          <li key={p.id} className="group relative [content-visibility:auto]">
            <button className="relative block aspect-square w-full cursor-grab overflow-hidden rounded-md bg-paper" title={`${p.name}: ziehen oder doppelklicken`} aria-label={`${p.name} einfügen`} draggable
              onDragStart={(e) => { rememberAsset(p); e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(p)); e.dataTransfer.effectAllowed = "copy"; }} onDoubleClick={() => placePhoto(p)} onKeyDown={(e) => { if (e.key === "Enter") placePhoto(p); }}>
              <Image src={imageUrl(p.id, "thumb")} alt="" fill unoptimized sizes="8rem" draggable={false} className="object-contain" loading={i < 6 ? "eager" : "lazy"} />
            </button>
            {used.has(p.id) && <span className="absolute top-1 left-1 rounded bg-accent px-1.5 text-xs font-medium text-white" title="Verwendungen im Buch">{used.get(p.id)}×</span>}
            {assets[p.id]?.avoid && <span className="absolute top-1 right-1 rounded bg-danger px-1.5 text-xs font-medium text-white" title={leftOut(assets[p.id]) ? "Gesperrte Person: Die Automatik lässt das Foto weg." : "Gesperrte Person: Die Automatik schneidet sie weg."}>{leftOut(assets[p.id]) ? "gesperrt" : "Zuschnitt"}</span>}
            {assets[p.id] && outOfSeries(assets[p.id]) && <span className="absolute bottom-1 left-1 rounded bg-panel/90 px-1.5 text-xs font-medium" title="Serie ähnlicher Fotos: Die Automatik nimmt ein anderes.">Serie</span>}
            <button className="absolute right-1 bottom-1 cursor-pointer rounded bg-panel/90 px-1.5 text-xs font-medium" onClick={() => setDetail(p)} aria-label={`Details zu ${p.name}`}>Info</button>
          </li>
        ))}
      </ul>
      {detail && <PhotoDialog photo={detail} canSearch={!!features?.smartSearch} onSimilar={(p) => { setDetail(null); void search({ similarTo: p.id }, `ähnlich zu ${p.name}`); }} onClose={() => setDetail(null)} />}
    </div>
  );
}

function TemplateIcon({ t }: { t: Template }) {
  const s = slots(t, t.area === "bleed" ? { x: 0, y: 0, w: 60, h: 60 } : { x: 5, y: 5, w: 50, h: 50 }, 2.5);
  return (
    <svg viewBox="0 0 60 60" className="w-full" aria-hidden>
      <rect width="60" height="60" fill="#fff" stroke="#dcd8d0" />
      {s.photos.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill="#9db8b2" />)}
      {s.texts.map((x, i) => <path key={i} d={`M${x.rect.x + 8} ${x.rect.y + x.rect.h / 2}h${x.rect.w - 16}`} stroke="#6a6f78" strokeWidth={x.role === "title" ? 3 : 1.5} />)}
    </svg>
  );
}
function Templates() {
  const page = useEditor((s) => s.doc.pages[s.page]);
  const n = page.elements.filter((e) => e.type === "photo" && e.assetId).length;
  return (
    <div className="space-y-3">
      <DesignList />
      <h3 className="border-t border-line pt-3 font-semibold">Nur Fotos</h3>
      <p className="text-muted">{page.locked ? "Diese Seite ist gesperrt." : n ? `Ordnet die ${n === 1 ? "eine Aufnahme" : `${n} Fotos`} dieser Seite neu an. Freie Plätze bleiben leere Rahmen.` : "Legt leere Rahmen an, die du mit Fotos füllst."}</p>
      <ul className="grid grid-cols-3 gap-2">
        {TEMPLATES.filter((t) => t.photos >= n).map((t) => (
          <li key={t.id}><button className="w-full cursor-pointer rounded border border-transparent p-0.5 hover:border-accent disabled:opacity-40" disabled={page.locked} title={t.name} aria-label={t.name} onClick={() => applyTemplateToPage(t)}><TemplateIcon t={t} /></button></li>
        ))}
      </ul>
    </div>
  );
}

const AREA = { ...DEFAULT_PRINT, width: 60, height: 60, bleed: 0 };
function Swatch({ bg, id }: { bg: Background; id: string }) {
  const nodes = backgroundNodes(bg, { x: 0, y: 0, w: 60, h: 60 }, { print: AREA, assets: {}, image: () => null, metrics: () => FALLBACK, scope: "sw" }, id);
  return <svg viewBox="0 0 60 60" className="block w-full rounded border border-line" aria-hidden>{nodes.map((x, i) => toReact(x, i))}</svg>;
}
function Backgrounds() {
  const page = useEditor((s) => s.doc.pages[s.page]);
  const photo = useEditor((s) => { const e = selected(s)[0]; return e?.type === "photo" ? e.assetId : null; });
  const [all, setAll] = useState(false);
  const bg = page.background;
  const put = (b: Background) => setBackground(b, all);
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={all} onChange={(e) => setAll(e.target.checked)} />Für das ganze Buch übernehmen</label>
      <ul className="grid grid-cols-4 gap-2">
        {BACKGROUNDS.map((b) => (
          <li key={b.id}><button className="w-full cursor-pointer rounded p-0.5 aria-pressed:ring-2 aria-pressed:ring-accent" aria-pressed={JSON.stringify(b.value) === JSON.stringify(bg)} disabled={page.locked && !all} title={b.name} aria-label={`Hintergrund ${b.name}`} onClick={() => put(b.value)}><Swatch bg={b.value} id={b.id} /></button></li>
        ))}
      </ul>
      <button className="btn w-full" disabled={!photo || page.locked} onClick={() => put({ type: "photo", assetId: photo!, blur: 0.5, tint: "#ffffff", tintOpacity: 0.35 })}>Foto unscharf als Hintergrund</button>
      <div className="grid grid-cols-2 gap-2">
        {bg.type === "color" && <Color label="Farbe" value={bg.color} onChange={(color) => put({ ...bg, color })} />}
        {bg.type === "gradient" && <><Color label="Von" value={bg.from} onChange={(from) => put({ ...bg, from })} /><Color label="Nach" value={bg.to} onChange={(to) => put({ ...bg, to })} /></>}
        {bg.type === "pattern" && <><Color label="Muster" value={bg.fg} onChange={(fg) => put({ ...bg, fg })} /><Color label="Grund" value={bg.bg} onChange={(v) => put({ ...bg, bg: v })} /></>}
        {bg.type === "photo" && <Color label="Tönung" value={bg.tint} onChange={(tint) => put({ ...bg, tint })} />}
      </div>
      {bg.type === "gradient" && <Slider label="Winkel" value={bg.angle} min={0} max={360} step={5} neutral={180} onChange={(angle) => put({ ...bg, angle })} />}
      {bg.type === "pattern" && <Slider label="Größe" value={bg.scale} min={0.3} max={5} step={0.1} neutral={1} onChange={(scale) => put({ ...bg, scale })} />}
      {bg.type === "photo" && <><Slider label="Unschärfe" value={bg.blur} onChange={(blur) => put({ ...bg, blur })} /><Slider label="Tönung" value={bg.tintOpacity} onChange={(tintOpacity) => put({ ...bg, tintOpacity })} /></>}
    </div>
  );
}
