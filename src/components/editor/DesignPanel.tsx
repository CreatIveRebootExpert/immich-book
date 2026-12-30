"use client";
import { useId, useMemo, useRef, useState } from "react";
import { DEFAULT_PRINT } from "@/lib/book/presets";
import { PALETTE, TEXT_ROLES } from "@/lib/book/schema";
import type { BookStyle, Element, TextRole } from "@/lib/book/types";
import { buildDesign, DESIGNS, designPages, type Design } from "@/lib/design/layouts";
import { ORNAMENTS } from "@/lib/design/ornaments";
import { sizedStyle, STYLES } from "@/lib/design/styles";
import { svgToArt } from "@/lib/design/svg";
import type { FrameKind } from "@/lib/design/frames";
import { pictureRect } from "@/lib/book/geometry";
import { frameNodes } from "@/lib/render/frames";
import { ornamentNodes } from "@/lib/render/page";
import { toReact } from "../render/react";
import { FramePicker } from "../FramePicker";
import { addBorder, addOrnament, addShape, applyDesign, setStyle } from "./actions";
import { FontSelect, ROLE_NAMES } from "./Inspector";
import { useEditor } from "./store";
import { Color, Num } from "./ui";

const PRINT = { ...DEFAULT_PRINT, bleed: 0 };
/** Vereinfachtes Bild einer Gestaltung in den Farben des Buchs: Texte als Balken, Fotos als Flächen */
function sketch(list: Element[], id: string) {
  return list.map((e) => {
    const turn = e.rotation ? `rotate(${e.rotation} ${e.x + e.w / 2} ${e.y + e.h / 2})` : undefined;
    if (e.type === "ornament") return <g key={e.id} transform={turn}>{ornamentNodes(e).map((n, i) => toReact(n, i))}</g>;
    if (e.type === "photo" && e.frame) { const p = pictureRect(e); return <g key={e.id} transform={turn}><rect x={p.x} y={p.y} width={p.w} height={p.h} fill="#9db8b2" />{frameNodes(e, e.frame, `${id}-${e.id}`).map((n, i) => toReact(n, i))}</g>; }
    if (e.type === "photo") return <g key={e.id} transform={turn}><rect x={e.x} y={e.y} width={e.w} height={e.h} fill={e.polaroid ? "#fff" : "#9db8b2"} stroke={e.polaroid ? "#bbb" : undefined} />{e.polaroid && <rect x={e.x + e.w * 0.07} y={e.y + e.w * 0.07} width={e.w * 0.86} height={e.w * 0.8} fill="#9db8b2" />}</g>;
    if (e.type === "text") { const lines = e.role === "body" ? 4 : 1; const h = Math.min(e.h / lines, e.role === "title" ? 9 : 4); return Array.from({ length: lines }, (_, i) => <rect key={`${e.id}-${i}`} x={e.align === "center" ? e.x + e.w * 0.22 : e.x} y={e.y + (e.h / lines) * (i + 0.5) - h / 2} width={e.w * (e.align === "center" ? 0.56 : lines > 1 && i === 3 ? 0.5 : 0.9)} height={h} fill={e.color} fillOpacity={0.75} />); }
    return <rect key={e.id} x={e.x} y={e.y + e.h / 2 - 0.5} width={e.w} height={1} fill={e.stroke} />;
  });
}
function DesignIcon({ design, style, frame }: { design: Design; style: BookStyle; frame?: FrameKind }) {
  const id = useId().replace(/[^\w-]/g, "");
  const d = useMemo(() => {
    let n = 0;
    return buildDesign({ design, photos: [], texts: {}, print: PRINT, style: sizedStyle(style, PRINT), side: "right", frame, makeId: () => `d${n++}`, samples: true });
  }, [design, style, frame]);
  const wide = design.spread;
  return (
    <svg viewBox={`0 0 ${wide ? 420 : 210} 210`} className="block w-full rounded border border-line" aria-hidden>
      <rect width="420" height="210" fill={style.colors.paper} />
      {wide && <>{sketch(d.left, `${id}l`)}<g transform="translate(210 0)">{sketch(d.right, id)}</g><path d="M210 0v210" stroke="#00000022" /></>}
      {!wide && sketch(d.right, id)}
    </svg>
  );
}

export function DesignList() {
  const doc = useEditor((s) => s.doc);
  const page = useEditor((s) => s.page);
  const [busy, setBusy] = useState(false);
  const [frame, setFrame] = useState<FrameKind | "auto">("auto");
  const own = frame === "auto" ? undefined : frame;
  const reason = (d: Design): string | null => {
    const at = designPages(d, doc.pages.length, page, !!doc.print.cover);
    if (!at) return "braucht eine Doppelseite";
    if (at.some((i) => doc.pages[i].locked)) return "Seite gesperrt";
    const n = at.flatMap((i) => doc.pages[i].elements).filter((e) => e.type === "photo" && e.assetId).length;
    return n > d.photos ? `fasst nur ${d.photos === 1 ? "ein Foto" : `${d.photos} Fotos`}` : null;
  };
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Gestaltete Seiten</h3>
      <p className="text-muted">Übernimmt Fotos und Texte der Seite, ersetzt Ornamente und Linien. Farben und Schriften folgen dem Buchstil.</p>
      <details>
        <summary className="cursor-pointer font-medium">Rahmen der Fotos</summary>
        <p className="my-2 text-muted">Ersetzt in den Gestaltungen die Sofortbilder. Randlose Fotos bleiben ohne Rahmen.</p>
        <FramePicker label="Rahmen der Fotos" value={frame} extra={[{ value: "auto", name: "Wie vorgesehen", art: "polaroid" }]} style={doc.style} onPick={setFrame} />
      </details>
      <ul className="grid grid-cols-2 gap-2">
        {DESIGNS.map((d) => {
          const why = reason(d);
          return (
            <li key={d.id} className={d.spread ? "col-span-2" : ""}>
              <button className="w-full cursor-pointer rounded border border-transparent p-1 text-left hover:border-accent disabled:cursor-default disabled:opacity-40" disabled={!!why || busy} title={d.hint} aria-label={d.name} onClick={() => { setBusy(true); void applyDesign(d, own).finally(() => setBusy(false)); }}>
                <DesignIcon design={d} style={doc.style} frame={own} />
                <span className="mt-1 block text-xs">{d.name}{why && <span className="text-muted">, {why}</span>}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const COLOR_NAMES: Record<(typeof PALETTE)[number], string> = { paper: "Papier", ink: "Text", title: "Titel", accent: "Akzent", ornament: "Ornament" };

export function DesignPanel() {
  const doc = useEditor((s) => s.doc);
  const page = useEditor((s) => s.page);
  const { style, print } = doc;
  const locked = doc.pages[page].locked;
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const own = (next: Partial<BookStyle>, key: string | null = null) => void setStyle({ ...style, ...next, id: "eigen" }, key);
  const role = (r: TextRole, next: Partial<BookStyle["roles"][TextRole]>) => own({ roles: { ...style.roles, [r]: { ...style.roles[r], ...next } } });
  async function upload(f: File | undefined) {
    setError("");
    if (!f) return;
    try {
      addOrnament("own", svgToArt(await f.text(), f.name.replace(/\.svg$/i, "")));
    } catch (e) { setError((e as Error).message); }
    if (file.current) file.current.value = "";
  }
  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="font-semibold">Buchstil</h3>
        <p className="text-muted">Gilt für das ganze Buch. Gesperrte Seiten und von Hand Geändertes bleiben.</p>
        <ul className="grid grid-cols-2 gap-2">
          {STYLES.map(({ name, value: v }) => (
            <li key={v.id}>
              <button className="w-full cursor-pointer rounded border border-line p-2 text-left aria-pressed:ring-2 aria-pressed:ring-accent" style={{ background: v.colors.paper, color: v.colors.title }} aria-pressed={style.id === v.id} aria-label={`Buchstil ${name}`} onClick={() => void setStyle(sizedStyle(v, print))}>
                <span className="block truncate font-medium">{name}</span>
                <span className="mt-1 flex gap-1">{(["title", "accent", "ornament", "ink"] as const).map((c) => <span key={c} className="size-3 rounded-full" style={{ background: v.colors[c] }} />)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-3 gap-2">
          {PALETTE.map((c) => <Color key={c} label={COLOR_NAMES[c]} value={style.colors[c]} onChange={(v) => own({ colors: { ...style.colors, [c]: v } }, `style-${c}`)} />)}
        </div>
        <details className="space-y-3">
          <summary className="cursor-pointer font-medium">Schriften je Textrolle</summary>
          {TEXT_ROLES.map((r) => (
            <div key={r} className="grid grid-cols-[1fr_4.5rem] gap-2 pt-1">
              <FontSelect label={ROLE_NAMES[r]} value={style.roles[r].font} onChange={(font) => role(r, { font })} />
              <Num label="Größe" unit="pt" min={4} max={400} value={style.roles[r].sizePt} onChange={(sizePt) => role(r, { sizePt })} />
            </div>
          ))}
        </details>
      </section>
      <section className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Formen</h3>
        <div className="grid grid-cols-3 gap-1.5">
          <button className="btn" disabled={locked} onClick={() => addShape("line")}>Linie</button>
          <button className="btn" disabled={locked} onClick={() => addShape("rect")}>Rechteck</button>
          <button className="btn" disabled={locked} onClick={() => addShape("ellipse")}>Kreis</button>
        </div>
      </section>
      <section className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Rahmen</h3>
        <p className="text-muted">Freier Rahmen für Texte, Karten und Flächen. Fotos bekommen ihren unter „Eigenschaften“.</p>
        <FramePicker label="Rahmen einfügen" value={null} style={style} disabled={locked} onPick={addBorder} />
      </section>
      <section className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Ornamente</h3>
        <ul className="grid grid-cols-4 gap-1.5">
          {Object.entries(ORNAMENTS).map(([id, a]) => (
            <li key={id}>
              <button className="grid aspect-square w-full cursor-pointer place-items-center rounded border border-line bg-panel p-1.5 hover:border-accent disabled:opacity-40" disabled={locked} title={a.name} aria-label={`Ornament ${a.name}`} onClick={() => addOrnament(id)}>
                <svg viewBox={`0 0 ${a.w} ${a.h}`} className="max-h-full w-full" aria-hidden>{ornamentNodes({ id, type: "ornament", ornament: id, art: null, x: 0, y: 0, w: a.w, h: a.h, rotation: 0, opacity: 1, across: "no", color: "#5f7d74", flip: false }).map((n, i) => toReact(n, i))}</svg>
              </button>
            </li>
          ))}
        </ul>
        <input ref={file} type="file" accept=".svg,image/svg+xml" className="hidden" aria-label="SVG-Datei wählen" onChange={(e) => void upload(e.target.files?.[0])} />
        <button className="btn w-full" disabled={locked} onClick={() => file.current?.click()}>Eigene SVG-Grafik einfügen</button>
        <p className="text-muted">Übernommen werden nur die Umrisse, in einer Farbe.</p>
        {error && <p role="alert" className="text-danger">{error}</p>}
      </section>
    </div>
  );
}
