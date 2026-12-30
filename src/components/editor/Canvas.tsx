"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { bleedRect, bounds, coverPages, cropRect, facingIndex, gutterRect, overlaps, pagePrint, pageSide, pictureRect, pitch, safeRect, spreads, type Rect } from "@/lib/book/geometry";
import { resize, snapDelta, snapLines, type Guides, type Handle } from "@/lib/book/snap";
import type { Element, PhotoElement } from "@/lib/book/types";
import type { Photo } from "@/lib/immich/types";
import { PageLayer, SpineLayer } from "../render/PageLayer";
import { placePhoto } from "./actions";
import { begin, cancelGesture, change, commit, edit, select, selected, useEditor } from "./store";

export type ViewOptions = { guides: boolean; bleed: boolean; snap: boolean; zoom: number };
type Point = { x: number; y: number };
type Gesture =
  | { kind: "move"; start: Point; items: Map<string, Element>; box: Rect; lines: Guides; moved: boolean }
  | { kind: "resize"; start: Point; el: Element; handle: Handle; lines: Guides }
  | { kind: "rotate"; el: Element }
  | { kind: "pan"; start: Point; el: PhotoElement }
  | { kind: "marquee"; start: Point; page: number; add: string[] };

const HANDLES: [Handle, number, number, string][] = [
  ["nw", 0, 0, "nwse-resize"], ["n", 0.5, 0, "ns-resize"], ["ne", 1, 0, "nesw-resize"], ["e", 1, 0.5, "ew-resize"],
  ["se", 1, 1, "nwse-resize"], ["s", 0.5, 1, "ns-resize"], ["sw", 0, 1, "nesw-resize"], ["w", 0, 0.5, "ew-resize"],
];
const NONE: Guides = { x: [], y: [] };
export const DRAG_TYPE = "application/x-immich-photo";
/** Spielraum in Bildschirmpunkten, mit dem sich dünne Linien und Buchstaben greifen lassen */
const REACH = 5;
const AROUND = [[0, 0], ...[0, 45, 90, 135, 180, 225, 270, 315].map((a) => [Math.cos((a * Math.PI) / 180) * REACH, Math.sin((a * Math.PI) / 180) * REACH])];

/**
 * Elemente unter dem Zeiger, das zu greifende zuerst. Rahmen, Ornamente und Texte haben eine unsichtbare Fläche über ihre ganze Größe
 * (`hitArea`); wo dort nichts gezeichnet ist, geht vor, was darunter sichtbar ist.
 */
function hits(e: { clientX: number; clientY: number }): string[] {
  const idOf = (n: globalThis.Element) => n.closest<SVGElement>("[data-el]")?.dataset.el;
  const at = AROUND.map(([x, y]) => document.elementsFromPoint(e.clientX + x, e.clientY + y));
  const drawn = new Set(at.flat().filter((n) => n.getAttribute("pointer-events") !== "all").map(idOf));
  const ids = [...new Set(at[0].map(idOf))].filter((id) => id !== undefined);
  return [...ids.filter((id) => drawn.has(id)), ...ids.filter((id) => !drawn.has(id))];
}
const r2 = (v: number) => Math.round(v * 100) / 100;

export function Canvas({ view, onEditText }: { view: ViewOptions; onEditText: () => void }) {
  const doc = useEditor((s) => s.doc);
  const assets = useEditor((s) => s.assets);
  const active = useEditor((s) => s.page);
  const selection = useEditor((s) => s.selection);
  const cropping = useEditor((s) => s.cropping);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [room, setRoom] = useState({ w: 800, h: 600 });
  const [guides, setGuides] = useState<Guides>(NONE);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [moving, setMoving] = useState(false);
  const [drop, setDrop] = useState(false);

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);

  const cover = !!doc.print.cover;
  const print = pagePrint(doc.print, active);
  const step = pitch(print);
  const spread = useMemo(() => spreads(doc.pages.length, cover).find((s) => s.includes(active)) ?? [null, 0], [doc.pages.length, active, cover]);
  const margin = view.bleed ? print.bleed + 4 : 4;
  const area = { x: -margin, y: -margin, w: step + print.width + 2 * margin, h: print.height + 2 * margin };
  const scale = Math.max(0.2, Math.min((room.w - 24) / area.w, (room.h - 24) / area.h)) * view.zoom;
  const px = 1 / scale;
  const offset = (page: number) => (pageSide(page) === "right" ? step : 0);
  const chosen = selected({ doc, page: active, selection });
  const locked = doc.pages[active]?.locked;
  const single = chosen.length === 1 ? chosen[0] : null;

  function point(e: { clientX: number; clientY: number }, page: number): Point {
    const r = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale + area.x - offset(page), y: (e.clientY - r.top) / scale + area.y };
  }
  const pageAt = (e: { clientX: number; clientY: number }) => {
    const x = point(e, 1).x;
    const p = x < (step + print.width) / 2 ? spread[0] : spread[1];
    return p ?? spread[0] ?? spread[1] ?? 0;
  };
  const lines = (page: number, skip: string[]) => snapLines(print, pageSide(page), doc.pages[page].elements.filter((e) => !skip.includes(e.id)).map(bounds));

  function down(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const target = e.target as SVGElement;
    const page = pageAt(e);
    const handle = target.dataset.handle as Handle | "rotate" | undefined;
    const p = point(e, active);
    // Ein offenes Eingabefeld soll seinen Wert vor der Geste übernehmen.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    svg.current!.setPointerCapture(e.pointerId);
    if (handle && single && !locked) {
      gesture.current = handle === "rotate" ? { kind: "rotate", el: single } : { kind: "resize", start: p, el: single, handle, lines: lines(active, [single.id]) };
      return begin();
    }
    const under = hits(e);
    const id = under[0];
    if (cropping && under.includes(cropping) && single?.type === "photo") {
      gesture.current = { kind: "pan", start: p, el: single };
      return begin();
    }
    if (!id) {
      const add = e.shiftKey && page === active ? selection : [];
      select(add, page);
      gesture.current = { kind: "marquee", start: point(e, page), page, add };
      return;
    }
    const same = page === active || selection.includes(id);
    const owner = doc.pages.findIndex((q) => q.elements.some((x) => x.id === id));
    let ids = same && selection.includes(id) ? selection : [id];
    if (e.shiftKey && owner === active) ids = selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id];
    if (ids !== selection || owner !== active) select(ids, owner);
    if (doc.pages[owner].locked || !ids.length) return;
    const items = new Map(doc.pages[owner].elements.filter((x) => ids.includes(x.id)).map((x) => [x.id, x]));
    const bs = [...items.values()].map(bounds);
    const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
    gesture.current = {
      kind: "move", start: point(e, owner), items, moved: false, lines: lines(owner, ids),
      box: { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y },
    };
    begin();
  }

  function move(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g) return;
    const tolerance = view.snap && !e.altKey ? 6 * px : 0;
    if (g.kind === "marquee") {
      const p = point(e, g.page);
      const r = { x: Math.min(p.x, g.start.x), y: Math.min(p.y, g.start.y), w: Math.abs(p.x - g.start.x), h: Math.abs(p.y - g.start.y) };
      setMarquee(r);
      const hit = doc.pages[g.page].elements.filter((el) => overlaps(r, bounds(el))).map((el) => el.id);
      useEditor.setState({ selection: [...new Set([...g.add, ...hit])] });
      return;
    }
    const p = point(e, active);
    if (g.kind === "move") {
      let dx = p.x - g.start.x;
      let dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) < 3 * px) return;
      if (!g.moved) { g.moved = true; setMoving(true); }
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const b = g.box;
      const sx = snapDelta([b.x + dx, b.x + b.w / 2 + dx, b.x + b.w + dx], g.lines.x, tolerance);
      const sy = snapDelta([b.y + dy, b.y + b.h / 2 + dy, b.y + b.h + dy], g.lines.y, tolerance);
      setGuides({ x: sx.line === null ? [] : [sx.line], y: sy.line === null ? [] : [sy.line] });
      edit([...g.items.keys()], (el) => { const o = g.items.get(el.id)!; el.x = r2(o.x + dx + sx.delta); el.y = r2(o.y + dy + sy.delta); });
    } else if (g.kind === "resize") {
      let { x, y } = p;
      const show: Guides = { x: [], y: [] };
      if (!g.el.rotation && !e.shiftKey) {
        const sx = /[ew]/.test(g.handle) ? snapDelta([x], g.lines.x, tolerance) : { delta: 0, line: null };
        const sy = /[ns]/.test(g.handle) ? snapDelta([y], g.lines.y, tolerance) : { delta: 0, line: null };
        x += sx.delta; y += sy.delta;
        if (sx.line !== null) show.x.push(sx.line);
        if (sy.line !== null) show.y.push(sy.line);
      }
      setGuides(show);
      const r = resize(g.el, g.handle, x, y, e.shiftKey);
      edit([g.el.id], (el) => { el.x = r2(r.x); el.y = r2(r.y); el.w = r2(r.w); el.h = r2(r.h); });
    } else if (g.kind === "rotate") {
      const c = { x: g.el.x + g.el.w / 2, y: g.el.y + g.el.h / 2 };
      let a = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else if (tolerance && Math.abs(a - Math.round(a / 90) * 90) < 2) a = Math.round(a / 90) * 90;
      a = ((((Math.round(a * 10) / 10) % 360) + 540) % 360) - 180;
      edit([g.el.id], (el) => { el.rotation = a; });
    } else {
      const asset = assets[g.el.assetId!];
      const pic = pictureRect(g.el);
      const c = cropRect(asset, pic, g.el.crop);
      const a = (-g.el.rotation * Math.PI) / 180;
      const dx = p.x - g.start.x, dy = p.y - g.start.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      const cx = Math.min(1 - c.w / 2, Math.max(c.w / 2, c.x + c.w / 2 - (lx / pic.w) * c.w));
      const cy = Math.min(1 - c.h / 2, Math.max(c.h / 2, c.y + c.h / 2 - (ly / pic.h) * c.h));
      edit([g.el.id], (el) => { if (el.type === "photo") el.crop = { ...el.crop, cx, cy }; });
    }
  }

  function up() {
    const g = gesture.current;
    gesture.current = null;
    setGuides(NONE);
    setMarquee(null);
    setMoving(false);
    if (!g || g.kind === "marquee") return;
    if (g.kind === "move" && g.moved) {
      // Elemente gehören zu der Seite, auf der ihre Mitte liegt.
      const other = spread[0] === active ? spread[1] : spread[0];
      const now = useEditor.getState().doc.pages[active].elements.filter((el) => g.items.has(el.id));
      const mid = now.reduce((s, el) => s + el.x + el.w / 2, 0) / now.length;
      const crossed = pageSide(active) === "left" ? mid > (step + print.width) / 2 : mid < (print.width - step) / 2;
      if (other !== null && crossed && !doc.pages[other].locked) {
        const shift = pageSide(active) === "left" ? -step : step;
        change((d) => {
          const from = d.pages[active];
          const list = from.elements.filter((el) => g.items.has(el.id));
          from.elements = from.elements.filter((el) => !g.items.has(el.id));
          for (const el of list) el.x = r2(el.x + shift);
          d.pages[other].elements.push(...list);
        });
        useEditor.setState({ page: other });
      }
    }
    commit();
  }

  function double(e: React.MouseEvent) {
    // Nach setPointerCapture ist die ganze Fläche das Ziel, nicht das Element unter dem Zeiger.
    const id = hits(e)[0];
    const el = doc.pages[active].elements.find((x) => x.id === id);
    if (!el || locked) return;
    if (el.type === "text") return onEditText();
    if (el.type === "photo" && el.assetId) useEditor.setState({ cropping: cropping === el.id ? null : el.id, selection: [el.id] });
  }

  useEffect(() => {
    // React bindet wheel passiv; im Zuschnitt muss das Scrollen der Seite unterbleiben.
    const node = svg.current!;
    const wheel = (e: WheelEvent) => {
      const { cropping: id } = useEditor.getState();
      if (!id) return;
      e.preventDefault();
      edit([id], (el) => { if (el.type === "photo") el.crop.zoom = Math.min(10, Math.max(1, el.crop.zoom * Math.exp(-e.deltaY * 0.002))); }, `zoom-${id}`);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && gesture.current) { cancelGesture(); gesture.current = null; setGuides(NONE); setMoving(false); } };
    window.addEventListener("keydown", esc);
    return () => { node.removeEventListener("wheel", wheel); window.removeEventListener("keydown", esc); };
  }, []);

  function dropped(e: React.DragEvent) {
    e.preventDefault();
    setDrop(false);
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (!raw) return;
    const page = pageAt(e);
    const frame = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest<SVGElement>("[data-el]")?.dataset.el).find((id) => doc.pages[page].elements.some((el) => el.id === id && el.type === "photo"));
    placePhoto(JSON.parse(raw) as Photo, { page, ...point(e, page), frame: frame ?? null });
  }

  const pages = [...spread].filter((p): p is number => p !== null).sort((a) => (a === active ? 1 : -1));
  const visible = (page: number) => {
    const b = view.bleed ? print.bleed : 0;
    return pageSide(page) === "right" ? { x: 0, y: -b, width: print.width + b, height: print.height + 2 * b } : { x: -b, y: -b, width: print.width + b, height: print.height + 2 * b };
  };

  return (
    <div ref={box} className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-[#d9d6cf]">
      <div className="flex min-h-full min-w-full items-center justify-center" style={{ width: "max-content" }}>
        <svg ref={svg} role="application" aria-label={cover && active < 2 ? "Umschlag" : `Seiten ${pages.map((p) => p + 1 - coverPages(doc.print)).sort((a, b) => a - b).join(" und ")}`} width={area.w * scale} height={area.h * scale} viewBox={`${area.x} ${area.y} ${area.w} ${area.h}`}
          className={`block touch-none ${drop ? "outline-2 outline-accent" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={double}
          onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setDrop(true); } }} onDragLeave={() => setDrop(false)} onDrop={dropped}>
          {step > print.width && (
            <g transform={`translate(${print.width} 0)`}>
              <SpineLayer back={doc.pages[1]} front={doc.pages[0]} style={doc.style} print={print} assets={assets} size="medium" scope="m" />
              {view.guides && <rect data-guide="spine" x={0} y={view.bleed ? -print.bleed : 0} width={step - print.width} height={print.height + (view.bleed ? 2 * print.bleed : 0)} fill="none" stroke="#a8322a" strokeOpacity="0.5" strokeWidth={px} pointerEvents="none" />}
            </g>
          )}
          {pages.map((i) => {
            const page = doc.pages[i];
            const s = safeRect(print, pageSide(i));
            const g = gutterRect(print, pageSide(i));
            // Beim Ziehen ist die aktive Seite nicht beschnitten; ein zweites Abbild auf der Gegenseite würde doppelt decken.
            const facing = moving && i !== active ? null : doc.pages[facingIndex(doc.pages.length, i, cover) ?? -1];
            const line = { fill: "none", strokeWidth: px, pointerEvents: "none" as const };
            return (
              <g key={page.id} transform={`translate(${offset(i)} 0)`} data-page={i}>
                <clipPath id={`page-${page.id}`}><rect {...visible(i)} /></clipPath>
                <g clipPath={moving && i === active ? undefined : `url(#page-${page.id})`}>
                  <PageLayer page={page} facing={facing} side={pageSide(i)} print={print} assets={assets} size={scale * print.width > 900 ? "large" : "medium"} scope="m" />
                </g>
                {view.guides && (
                  <g data-guides>
                    {print.gutter > 0 && <rect x={g.x} y={0} width={g.w} height={g.h} fill="#a8322a" fillOpacity="0.07" pointerEvents="none" />}
                    <rect data-guide="safe" x={s.x} y={s.y} width={s.w} height={s.h} {...line} stroke="#1f6f64" strokeDasharray={`${4 * px} ${3 * px}`} />
                    {view.bleed && <rect data-guide="bleed" x={bleedRect(print).x} y={bleedRect(print).y} width={bleedRect(print).w} height={bleedRect(print).h} {...line} stroke="#a8322a" strokeOpacity="0.5" clipPath={`url(#page-${page.id})`} />}
                  </g>
                )}
                <rect data-guide="trim" x={0} y={0} width={print.width} height={print.height} {...line} stroke={i === active ? "#1f6f64" : "#8b877e"} strokeWidth={(i === active ? 1.5 : 1) * px} />
                {page.locked && <text x={3} y={9} fontSize={5} fill="#a8322a" pointerEvents="none">Gesperrt</text>}
              </g>
            );
          })}
          <g transform={`translate(${offset(active)} 0)`}>
            {[...guides.x].map((x) => <line key={`x${x}`} x1={x} x2={x} y1={area.y} y2={area.y + area.h} stroke="#d0357e" strokeWidth={px} pointerEvents="none" />)}
            {[...guides.y].map((y) => <line key={`y${y}`} y1={y} y2={y} x1={-step} x2={step + print.width} stroke="#d0357e" strokeWidth={px} pointerEvents="none" />)}
            {chosen.map((el) => (
              <g key={el.id} transform={`rotate(${el.rotation} ${el.x + el.w / 2} ${el.y + el.h / 2})`} data-selected={el.id}>
                <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="none" stroke={cropping === el.id ? "#d0357e" : "#1f6f64"} strokeWidth={2 * px} pointerEvents="none" />
                {single && !locked && cropping !== el.id && (
                  <>
                    <line x1={el.x + el.w / 2} x2={el.x + el.w / 2} y1={el.y} y2={el.y - 22 * px} stroke="#1f6f64" strokeWidth={px} pointerEvents="none" />
                    <circle data-handle="rotate" cx={el.x + el.w / 2} cy={el.y - 22 * px} r={6 * px} fill="#fff" stroke="#1f6f64" strokeWidth={1.5 * px} style={{ cursor: "grab" }} />
                    {HANDLES.filter(([h]) => el.type !== "shape" || el.shape !== "line" || h === "e" || h === "w").map(([h, fx, fy, cursor]) => (
                      <rect key={h} data-handle={h} x={el.x + fx * el.w - 5 * px} y={el.y + fy * el.h - 5 * px} width={10 * px} height={10 * px} rx={2 * px} fill="#fff" stroke="#1f6f64" strokeWidth={1.5 * px} style={{ cursor: el.rotation ? "pointer" : cursor }} />
                    ))}
                  </>
                )}
              </g>
            ))}
            {marquee && <rect {...{ x: marquee.x, y: marquee.y, width: marquee.w, height: marquee.h }} fill="#1f6f64" fillOpacity="0.1" stroke="#1f6f64" strokeWidth={px} pointerEvents="none" />}
          </g>
        </svg>
      </div>
    </div>
  );
}
