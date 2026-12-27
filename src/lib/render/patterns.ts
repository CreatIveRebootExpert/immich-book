import type { Rect } from "../book/geometry";
import type { Background } from "../book/types";

type Pattern = Extract<Background, { type: "pattern" }>["pattern"];
const n = (v: number) => Math.round(v * 1000) / 1000;
const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;
const box = (x: number, y: number, w: number, hh: number) => `M${n(x)} ${n(y)}h${n(w)}v${n(hh)}h${n(-w)}z`;

/** Muster als ein einziger Vektorpfad: bleibt im PDF scharf und erzeugt kaum Knoten. */
export function patternPath(pattern: Pattern, r: Rect, scale: number): { d: string; stroke: number } {
  const s = 8 * scale;
  let d = "";
  const cells = (step: number, fn: (x: number, y: number, i: number, j: number) => string) => {
    for (let j = 0, y = r.y; y < r.y + r.h + step; y += step, j++) for (let i = 0, x = r.x; x < r.x + r.w + step; x += step, i++) d += fn(x, y, i, j);
  };
  switch (pattern) {
    case "dots":
      cells(s, (x, y, _i, j) => circle(x + (j % 2) * (s / 2), y, s * 0.09));
      return { d, stroke: 0 };
    case "stripes":
      for (let x = r.x; x < r.x + r.w; x += s) d += box(x, r.y, Math.min(s / 2, r.x + r.w - x), r.h);
      return { d, stroke: 0 };
    case "grid":
      for (let x = r.x; x <= r.x + r.w; x += s * 0.625) d += `M${n(x)} ${n(r.y)}v${n(r.h)}`;
      for (let y = r.y; y <= r.y + r.h; y += s * 0.625) d += `M${n(r.x)} ${n(y)}h${n(r.w)}`;
      return { d, stroke: 0.15 };
    case "lines":
      for (let y = r.y + s; y <= r.y + r.h; y += s) d += `M${n(r.x)} ${n(y)}h${n(r.w)}`;
      return { d, stroke: 0.2 };
    case "diagonal":
      for (let x = r.x - r.h; x < r.x + r.w; x += s * 1.4) d += `M${n(x)} ${n(r.y + r.h)}l${n(r.h)} ${n(-r.h)}h${n(s * 0.7)}l${n(-r.h)} ${n(r.h)}z`;
      return { d, stroke: 0 };
    case "waves":
      for (let y = r.y; y < r.y + r.h + s; y += s * 0.8) {
        d += `M${n(r.x)} ${n(y)}`;
        for (let x = r.x; x < r.x + r.w; x += 2 * s) d += `q${n(s / 2)} ${n(-s / 2)} ${n(s)} 0t${n(s)} 0`;
      }
      return { d, stroke: 0.35 };
    case "confetti": {
      // Fester Startwert, damit Editor und Druck dieselbe Streuung zeigen
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      cells(s * 1.3, (x, y) => circle(x + rnd() * s, y + rnd() * s, s * (0.05 + rnd() * 0.1)));
      return { d, stroke: 0 };
    }
    case "crosses":
      cells(s * 1.2, (x, y, _i, j) => `M${n(x + (j % 2) * s * 0.6 - s * 0.12)} ${n(y)}h${n(s * 0.24)}m${n(-s * 0.12)} ${n(-s * 0.12)}v${n(s * 0.24)}`);
      return { d, stroke: 0.3 };
    case "scales":
      cells(s, (x, y, _i, j) => (j % 1 === 0 ? `M${n(x - s / 2 + (j % 2) * (s / 2))} ${n(y)}a${n(s / 2)} ${n(s / 2)} 0 0 0 ${n(s)} 0` : ""));
      return { d, stroke: 0.25 };
    case "triangles":
      cells(s * 1.2, (x, y, i, j) => ((i + j) % 2 ? "" : `M${n(x)} ${n(y + s * 1.2)}l${n(s * 0.6)} ${n(-s * 1.2)}l${n(s * 0.6)} ${n(s * 1.2)}z`));
      return { d, stroke: 0 };
  }
}
