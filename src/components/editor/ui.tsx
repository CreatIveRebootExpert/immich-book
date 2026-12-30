"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={(e) => e.stopPropagation()} aria-label={title}
      className={`m-auto max-h-[90vh] w-full overflow-y-auto rounded-3xl border border-white/70 bg-panel/85 p-0 text-ink shadow-2xl backdrop-blur-2xl backdrop:bg-black/30 ${wide ? "max-w-4xl" : "max-w-xl"}`}>
      <div className="sticky top-0 z-10 flex items-center border-b border-line bg-panel px-5 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button className="btn btn-icon ml-auto" onClick={onClose} aria-label="Schließen">✕</button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

/** Zahlenfeld: übernimmt erst bei Enter oder Verlassen, damit Zwischenstände beim Tippen nichts verschieben. */
export function Num({ label, value, onChange, step = 1, min, max, unit, disabled }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string; disabled?: boolean }) {
  const shown = String(Math.round(value * 100) / 100).replace(".", ",");
  const [draft, setDraft] = useState<string | null>(null);
  const apply = (text: string) => {
    const v = Number(text.replace(",", "."));
    if (text.trim() && Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
    setDraft(null);
  };
  return (
    <label className="block">
      <span className="label">{label}{unit && ` (${unit})`}</span>
      <input className="field tabular-nums" inputMode="decimal" disabled={disabled} value={draft ?? shown} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== null && apply(draft)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") apply(e.currentTarget.value);
          if (e.key === "Escape") setDraft(null);
          if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); apply(String(value + (e.key === "ArrowUp" ? step : -step))); }
        }} />
    </label>
  );
}

/** Schieberegler: zeigt den Wert sofort, meldet ihn aber gebremst, weil Effekte ein neues Bild anfordern. */
export function Slider({ label, value, onChange, min = 0, max = 1, step = 0.01, neutral = 0, delay = 120, percent = max <= 2, disabled }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; neutral?: number; delay?: number; percent?: boolean; disabled?: boolean }) {
  const [live, setLive] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  const shown = live ?? value;
  const push = (v: number) => {
    setLive(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { latest.current(v); setLive(null); }, delay);
  };
  return (
    <label className="block">
      <span className="label flex">{label}<span className="ml-auto tabular-nums">{percent ? `${Math.round(shown * 100)} %` : Math.round(shown * 100) / 100}</span></span>
      <input type="range" className="w-full accent-accent" min={min} max={max} step={step} value={shown} disabled={disabled} onChange={(e) => push(Number(e.target.value))} onDoubleClick={() => push(neutral)} onKeyDown={(e) => e.stopPropagation()} />
    </label>
  );
}
export function Color({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input type="color" className="h-8 w-full cursor-pointer rounded-md border border-line bg-panel p-0.5" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
const PATHS = {
  left: "M3 2v16M6 5h11v3H6zM6 12h7v3H6z", hcenter: "M10 2v16M4 5h12v3H4zM6 12h8v3H6z", right: "M17 2v16M3 5h11v3H3zM7 12h7v3H7z",
  top: "M2 3h16M5 6h3v11H5zM12 6h3v7h-3z", vcenter: "M2 10h16M5 4h3v12H5zM12 6h3v8h-3z", bottom: "M2 17h16M5 3h3v11H5zM12 7h3v7h-3z",
  distx: "M2 3v14M18 3v14M8 5h4v10H8z", disty: "M3 2h14M3 18h14M5 8h10v4H5z",
  undo: "M8 4 4 8l4 4M4 8h8a4 4 0 0 1 0 8H8", redo: "M12 4l4 4-4 4M16 8H8a4 4 0 0 0 0 8h4",
  front: "M7 7h10v10H7zM13 7V3H3v10h4", back: "M3 3h10v10H3zM13 7h4v10H7v-4",
  trash: "M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11", copy: "M7 7h9v9H7zM13 7V4H4v9h3", lock: "M5 9h10v8H5zM7 9V6a3 3 0 0 1 6 0v3",
} as const;
export function IconButton({ icon, label, ...rest }: { icon: keyof typeof PATHS; label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="btn btn-icon" title={label} aria-label={label} {...rest}>
      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={PATHS[icon]} /></svg>
    </button>
  );
}
