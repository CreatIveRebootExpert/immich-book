"use client";
import { Canvas, invalidate } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import { setCustomFonts } from "@/lib/fonts/browser";
import type { CustomFont } from "@/lib/fonts/catalog";
import { spreadLabel } from "@/lib/book/cover";
import type { ShelfBook } from "@/lib/library";
import { FOV, Book3D, innerSpreads } from "./Book3D";
import { sheetUrl } from "./spine";
import { useReducedMotion, useWebgl } from "./support";

export default function Preview({ book, fonts }: { book: ShelfBook; fonts: CustomFont[] }) {
  useState(() => setCustomFonts(fonts));
  const webgl = useWebgl();
  const instant = useReducedMotion();
  const inner = innerSpreads(book);
  const max = inner.length + 1;
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(0);
  const position = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const goal = useRef(0);
  const dragging = useRef(false);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);

  const go = useCallback((to: number) => {
    const next = Math.min(max, Math.max(0, to));
    // Bei weniger Bewegung blättert nichts: Die neue Doppelseite blendet ein.
    if (instant && next !== goal.current) stage.current?.animate([{ opacity: 0 }, { opacity: 1 }], 300);
    goal.current = next;
    setStep(next);
    invalidate();
  }, [max, instant]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const to = { ArrowRight: goal.current + 1, PageDown: goal.current + 1, ArrowLeft: goal.current - 1, PageUp: goal.current - 1, Home: 0, End: max }[e.key];
      if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      go(to);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go, max]);

  const pages = inner[step - 1]?.filter((p) => p !== null) ?? [];
  const label = step === 0 ? "Titel" : step === max ? "Rückseite" : `${pages.length > 1 ? "Seiten" : "Seite"} ${spreadLabel(book.print, inner[step - 1])}`;

  const advance = useCallback((delta: number) => {
    let x = position.current;
    const to = goal.current;
    if (!dragging.current && x !== to) {
      const way = to - x;
      // Weite Sprünge laufen schneller, ein einzelnes Blatt braucht gut eine halbe Sekunde.
      const stride = Math.min(delta, 0.05) * Math.max(1.6, Math.abs(way) * 3);
      x = instant || Math.abs(way) <= stride ? to : x + Math.sign(way) * stride;
      position.current = x;
    }
    return { x, busy: dragging.current || x !== to };
  }, [instant]);

  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    dragging.current = false;
    if (!d) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (!d.moved) return go(goal.current + (e.clientX > box.left + box.width / 2 ? 1 : -1));
    go(Math.round(position.current + Math.sign(position.current - d.from) * 0.25));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="preview" data-ready={ready}>
      {webgl === false && (
        // Ohne WebGL bleiben die Bilder der Doppelseite
        <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-20">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {(step === 0 || step === max ? ["cover" as const] : pages).map((p) => <img key={p} src={sheetUrl(book, p)} alt={label} className="max-h-full min-w-0 object-contain shadow-lg" />)}
        </div>
      )}
      {webgl && (
        <div ref={stage} className="min-h-0 flex-1 cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={(e) => { drag.current = { x: e.clientX, from: position.current, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 6)) return;
            d.moved = dragging.current = true;
            const way = (d.x - e.clientX) / (e.currentTarget.clientWidth * 0.4);
            position.current = Math.min(max, Math.max(0, d.from + Math.min(1, Math.max(-1, way))));
            invalidate();
          }}
          onPointerUp={release} onPointerCancel={() => { drag.current = null; dragging.current = false; invalidate(); }}>
          <Canvas frameloop="demand" flat dpr={[1, 2]} camera={{ fov: FOV }} aria-label={`3D-Vorschau von ${book.title}`} role="img">
            <Book3D book={book} motion={{ position, advance }} onReady={setReady} />
          </Canvas>
        </div>
      )}
      <div className="glass absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full p-2">
        <button className="btn" disabled={step === 0} onClick={() => go(step - 1)}>← Zurück</button>
        <span className="min-w-36 text-center tabular-nums" role="status" data-testid="preview-label">{label}</span>
        <button className="btn" disabled={step === max} onClick={() => go(step + 1)}>Weiter →</button>
      </div>
    </div>
  );
}
