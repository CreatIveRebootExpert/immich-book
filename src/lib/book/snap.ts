import { bleedRect, safeRect, type Rect, type Side } from "./geometry";
import type { PrintSettings } from "./types";

export type Guides = { x: number[]; y: number[] };

/** Fanglinien: Schnittkante, Beschnitt, Sicherheitsbereich, Seitenmitte, Kanten und Mindestabstand anderer Elemente */
export function snapLines(p: PrintSettings, side: Side, others: Rect[]): Guides {
  const x: number[] = [];
  const y: number[] = [];
  for (const r of [{ x: 0, y: 0, w: p.width, h: p.height }, bleedRect(p), safeRect(p, side)]) { x.push(r.x, r.x + r.w); y.push(r.y, r.y + r.h); }
  x.push(p.width / 2);
  y.push(p.height / 2);
  for (const r of others) {
    x.push(r.x, r.x + r.w / 2, r.x + r.w, r.x - p.minGap, r.x + r.w + p.minGap);
    y.push(r.y, r.y + r.h / 2, r.y + r.h, r.y - p.minGap, r.y + r.h + p.minGap);
  }
  return { x, y };
}

/** Kleinste Verschiebung, die eine der Kanten auf eine Fanglinie bringt */
export function snapDelta(edges: number[], lines: number[], tolerance: number): { delta: number; line: number | null } {
  let best = { delta: 0, line: null as number | null };
  let dist = tolerance;
  for (const e of edges) for (const l of lines) if (Math.abs(l - e) < dist) { dist = Math.abs(l - e); best = { delta: l - e, line: l }; }
  return best;
}

export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const MIN = 5;
/** Größe über einen Griff ändern. (px, py) ist der Zeiger; die gegenüberliegende Seite bleibt auch gedreht liegen. */
export function resize<T extends Rect & { rotation: number }>(el: T, handle: Handle, px: number, py: number, keepRatio: boolean): Rect {
  const a = (el.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const lx = (px - cx) * cos + (py - cy) * sin;
  const ly = -(px - cx) * sin + (py - cy) * cos;
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  let w = sx ? Math.max(MIN, sx * lx + el.w / 2) : el.w;
  let h = sy ? Math.max(MIN, sy * ly + el.h / 2) : el.h;
  if (keepRatio) {
    const k = Math.max(sx ? w / el.w : 0, sy ? h / el.h : 0, MIN / Math.min(el.w, el.h));
    w = el.w * k;
    h = el.h * k;
  }
  const ox = (sx * (w - el.w)) / 2;
  const oy = (sy * (h - el.h)) / 2;
  const nx = cx + ox * cos - oy * sin;
  const ny = cy + ox * sin + oy * cos;
  return { x: nx - w / 2, y: ny - h / 2, w, h };
}
