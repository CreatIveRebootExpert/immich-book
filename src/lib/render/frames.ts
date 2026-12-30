import type { Rect } from "../book/geometry";
import type { Frame } from "../book/schema";
import { mix } from "../design/color";
import { frameInsets } from "../design/frames";
import { h, type Node } from "./nodes";

const n = (v: number) => Math.round(v * 1000) / 1000;
const inset = (r: Rect, x: number, y = x): Rect => ({ x: r.x + x, y: r.y + y, w: r.w - 2 * x, h: r.h - 2 * y });
const box = (r: Rect) => `M${n(r.x)} ${n(r.y)}h${n(r.w)}v${n(r.h)}h${n(-r.w)}z`;
const poly = (p: number[][]) => `M${p.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;
/** Durchscheinende Flächen und Linien (Schatten, Verlauf, Knicke) lassen den Zeiger durch: Sie liegen teils über der ganzen Öffnung. */
const fill = (d: string, color: string, opacity?: number) => h("path", { d, fill: color, "fill-rule": "evenodd", "fill-opacity": opacity, "pointer-events": opacity === undefined ? undefined : "none" });
const line = (d: string, color: string, width: number, opacity?: number) => h("path", { d, fill: "none", stroke: color, "stroke-width": n(width), "stroke-linejoin": "round", "stroke-linecap": "round", "stroke-opacity": opacity, "pointer-events": opacity === undefined ? undefined : "none" });
const dark = (c: string, t: number) => mix(c, "#1c0f05", t);
const pale = (c: string, t: number) => mix(c, "#ffffff", t);
/** Fester „Zufall“: Editor und Druck müssen dieselben Ränder zeichnen. */
const noise = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
/** Wie oft sich ein Muster auf einer Kante wiederholt; begrenzt, damit sehr schmale Rahmen das PDF nicht aufblähen. */
const pieces = (long: number, step: number, min: number, max = 240) => Math.min(max, Math.max(min, Math.round(long / step)));
/** Alle vier Ecken mit der Richtung ins Innere */
const corners = (r: Rect) => [[r.x, r.y, 1, 1], [r.x + r.w, r.y, -1, 1], [r.x + r.w, r.y + r.h, -1, -1], [r.x, r.y + r.h, 1, -1]];

/** Flächen, die einen Schatten werfen; die Landkarte ist zwischen ihren Rollen schmaler. */
export function frameOutline(r: Rect, frame: Frame): Rect[] {
  if (frame.kind !== "scroll") return [r];
  const { width: w } = frameInsets(r, frame), roll = ROLL * w;
  return [{ x: r.x + SHEET * w, y: r.y + roll / 2, w: r.w - 2 * SHEET * w, h: r.h - roll }, { ...r, h: roll }, { ...r, y: r.y + r.h - roll, h: roll }];
}

/**
 * Zeichnet einen Rahmen als Ring, was darunter liegt, bleibt in der Öffnung sichtbar. Alles ist Vektor.
 * `aged` legt bei der Landkarte Pergament und Altersflecken auch über die Öffnung: gut für Karten, nicht für Fotos.
 */
export function frameNodes(r: Rect, frame: Frame, id: string, aged = false): Node[] {
  const { width: w, x, y } = frameInsets(r, frame);
  // Der Ring greift eine Spur über das Bild, sonst blitzt an der Kante Papier durch.
  const pic = inset(r, x, y), hole = inset(pic, Math.min(0.06, w * 0.05));
  const { color, paper } = frame;
  switch (frame.kind) {
    case "line": return [
      fill(box(r) + box(hole), paper),
      line(box(inset(r, w * 0.13)), color, w * 0.26),
      line(box(inset(r, w * 0.62)), color, w * 0.09),
    ];
    case "corners": return blossom(r, hole, w, color, paper);
    case "deco": return deco(r, hole, w, color, paper);
    case "wood": return wood(r, hole, w, color);
    case "rope": return rope(r, hole, w, color, paper);
    case "stamp": return stamp(r, hole, w, color, paper);
    case "scroll": return scroll(r, hole, w, color, paper, id, aged);
  }
}

/** Linien mit eingezogenen Ecken, darin je eine Blüte */
function blossom(r: Rect, hole: Rect, w: number, color: string, paper: string): Node[] {
  const cove = (a: Rect, q: number) => `M${n(a.x + q)} ${n(a.y)}H${n(a.x + a.w - q)}A${n(q)} ${n(q)} 0 0 0 ${n(a.x + a.w)} ${n(a.y + q)}V${n(a.y + a.h - q)}A${n(q)} ${n(q)} 0 0 0 ${n(a.x + a.w - q)} ${n(a.y + a.h)}H${n(a.x + q)}A${n(q)} ${n(q)} 0 0 0 ${n(a.x)} ${n(a.y + a.h - q)}V${n(a.y + q)}A${n(q)} ${n(q)} 0 0 0 ${n(a.x + q)} ${n(a.y)}Z`;
  const at = corners(inset(r, w * 0.95));
  const petals = at.map(([cx, cy], i) => Array.from({ length: 5 }, (_, j) => {
    const a = ((j * 72 + i * 90 + 9) * Math.PI) / 180, p = (l: number, t: number) => `${n(cx + Math.cos(a + t) * l * w)} ${n(cy + Math.sin(a + t) * l * w)}`;
    // Fünf Blätter mit der Kerbe der Kirschblüte
    return `M${p(0.12, 0)}C${p(0.42, -0.75)} ${p(0.78, -0.5)} ${p(0.82, -0.16)}L${p(0.7, 0)}L${p(0.82, 0.16)}C${p(0.78, 0.5)} ${p(0.42, 0.75)} ${p(0.12, 0)}Z`;
  }).join("")).join("");
  const sprig = at.map(([cx, cy, sx, sy]) => [[sx, 0], [0, sy]].map(([ux, uy]) => {
    const p = (a: number, b: number) => `${n(cx + (ux * a + (ux ? 0 : sx) * b) * w)} ${n(cy + (uy * a + (uy ? 0 : sy) * b) * w)}`;
    return `M${p(1.15, -0.35)}C${p(1.6, -0.75)} ${p(2.1, -0.7)} ${p(2.5, -0.38)}C${p(2, -0.2)} ${p(1.6, -0.1)} ${p(1.15, -0.35)}Z`;
  }).join("")).join("");
  const seeds = at.map(([cx, cy]) => `M${n(cx - 0.13 * w)} ${n(cy)}a${n(0.13 * w)} ${n(0.13 * w)} 0 1 0 ${n(0.26 * w)} 0a${n(0.13 * w)} ${n(0.13 * w)} 0 1 0 ${n(-0.26 * w)} 0z`).join("");
  return [
    fill(box(r) + cove(hole, w * 1.5), paper),
    line(cove(inset(hole, -w * 0.12), w * 1.5), color, w * 0.08),
    line(cove(inset(r, w * 0.3), w * 0.5), color, w * 0.05, 0.7),
    fill(sprig, color, 0.55), fill(petals, mix(color, paper, 0.25)), fill(seeds, paper),
  ];
}

/** Getreppte Ecken mit Strahlenfächer */
function deco(r: Rect, hole: Rect, w: number, color: string, paper: string): Node[] {
  const steps = (a: Rect, s: number) => {
    const X = a.x + a.w, Y = a.y + a.h, t = 2 * s;
    return poly([[a.x + t, a.y], [X - t, a.y], [X - t, a.y + s], [X - s, a.y + s], [X - s, a.y + t], [X, a.y + t], [X, Y - t], [X - s, Y - t], [X - s, Y - s], [X - t, Y - s], [X - t, Y], [a.x + t, Y], [a.x + t, Y - s], [a.x + s, Y - s], [a.x + s, Y - t], [a.x, Y - t], [a.x, a.y + t], [a.x + s, a.y + t], [a.x + s, a.y + s], [a.x + t, a.y + s]]);
  };
  const fan = corners(inset(r, w * 0.32)).map(([cx, cy, sx, sy]) => Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * (Math.PI / 2), to = (i % 2 ? 1.2 : 1.62) * w;
    const from = 0.5 * w;
    return `M${n(cx + sx * Math.cos(a) * from)} ${n(cy + sy * Math.sin(a) * from)}L${n(cx + sx * Math.cos(a) * to)} ${n(cy + sy * Math.sin(a) * to)}`;
  }).join("")).join("");
  const sun = corners(inset(r, w * 0.32)).map(([cx, cy, sx, sy]) => `M${n(cx)} ${n(cy)}h${n(sx * 0.36 * w)}A${n(0.36 * w)} ${n(0.36 * w)} 0 0 ${sx * sy > 0 ? 1 : 0} ${n(cx)} ${n(cy + sy * 0.36 * w)}Z`).join("");
  return [
    fill(box(r) + steps(hole, w * 0.7), paper),
    line(box(inset(r, w * 0.07)), color, w * 0.14),
    line(box(inset(r, w * 0.32)), color, w * 0.05),
    line(steps(inset(hole, -w * 0.12), w * 0.7), color, w * 0.09),
    line(fan, color, w * 0.08), fill(sun, color),
  ];
}

/** Vier Leisten auf Gehrung, je nach Lichteinfall heller oder dunkler */
function wood(r: Rect, hole: Rect, w: number, color: string): Node[] {
  const X = r.x + r.w, Y = r.y + r.h, hx = hole.x, hy = hole.y, HX = hole.x + hole.w, HY = hole.y + hole.h;
  const bars: [number[][], string][] = [
    [[[r.x, r.y], [X, r.y], [HX, hy], [hx, hy]], pale(color, 0.16)],
    [[[X, r.y], [X, Y], [HX, HY], [HX, hy]], dark(color, 0.1)],
    [[[X, Y], [r.x, Y], [hx, HY], [HX, HY]], dark(color, 0.18)],
    [[[r.x, Y], [r.x, r.y], [hx, hy], [hx, HY]], pale(color, 0.05)],
  ];
  // Maserung: leicht gewellte Linien, die an der Gehrung enden
  const grain = (across: boolean, far: boolean, seed: number) => {
    const long = across ? r.w : r.h, out: string[] = [];
    for (let i = 0; i < 8; i++) {
      const t = 0.12 + (i + noise(seed + i) * 0.7) * 0.1, off = t * w;
      const from = off + noise(seed + i + 40) * long * 0.12, to = long - off - noise(seed + i + 80) * long * 0.12;
      const parts = pieces(to - from, w * 5, 2, 60);
      const at = (j: number) => { const u = from + ((to - from) * j) / parts, v = off + (j % parts ? (noise(seed * 3 + i * 17 + j) - 0.5) * w * 0.09 : 0); const c = far ? w - v : v; return across ? [r.x + u, (far ? Y - w : r.y) + c] : [(far ? X - w : r.x) + c, r.y + u]; };
      const p = Array.from({ length: parts + 1 }, (_, j) => at(j));
      out.push(p.slice(1).reduce((d, [px, py], j) => { const [ax, ay] = p[j]; return `${d}${across ? `C${n((ax + px) / 2)} ${n(ay)} ${n((ax + px) / 2)} ${n(py)}` : `C${n(ax)} ${n((ay + py) / 2)} ${n(px)} ${n((ay + py) / 2)}`} ${n(px)} ${n(py)}`; }, `M${n(p[0][0])} ${n(p[0][1])}`));
    }
    return out;
  };
  const lines = [...grain(true, false, 1), ...grain(false, true, 2), ...grain(true, true, 3), ...grain(false, false, 4)];
  return [
    ...bars.map(([p, c]) => fill(poly(p), c)),
    line(lines.filter((_, i) => i % 2).join(""), dark(color, 0.55), w * 0.035, 0.45),
    line(lines.filter((_, i) => !(i % 2)).join(""), dark(color, 0.4), w * 0.02, 0.5),
    line(corners(r).map(([cx, cy], i) => { const [ix, iy] = corners(hole)[i]; return `M${n(cx)} ${n(cy)}L${n(ix)} ${n(iy)}`; }).join(""), dark(color, 0.6), w * 0.025, 0.7),
    line(box(inset(r, w * 0.03)), dark(color, 0.45), w * 0.06),
    line(box(inset(r, w * 0.1)), pale(color, 0.45), w * 0.035, 0.6),
    line(box(inset(hole, -w * 0.13)), pale(color, 0.4), w * 0.04, 0.6),
    line(box(inset(hole, -w * 0.045)), dark(color, 0.6), w * 0.09),
  ];
}

/** Gedrehtes Tau mit aufgerollten Enden in den Ecken */
function rope(r: Rect, hole: Rect, w: number, color: string, paper: string): Node[] {
  const t = w * 0.5, mid = inset(r, w * 0.6), edge = dark(color, 0.5), strands: string[] = [], shade: string[] = [];
  const run = (x: number, y: number, long: number, across: boolean) => {
    const count = pieces(long, t * 0.62, 1), s = long / count;
    const p = (u: number, v: number) => (across ? `${n(x + u)} ${n(y + v)}` : `${n(x - v)} ${n(y + u)}`);
    for (let i = 0; i < count; i++) {
      const a = i * s, e = t * 0.46;
      strands.push(`M${p(a - s * 0.35, e)}C${p(a + s * 0.05, e)} ${p(a + s * 0.25, -e)} ${p(a + s * 0.75, -e)}C${p(a + s * 1.15, -e)} ${p(a + s * 0.95, e * 0.5)} ${p(a + s * 0.45, e)}Z`);
      shade.push(`M${p(a + s * 0.12, e * 0.55)}C${p(a + s * 0.3, e * 0.1)} ${p(a + s * 0.45, -e * 0.55)} ${p(a + s * 0.72, -e * 0.62)}`);
    }
  };
  run(mid.x, mid.y, mid.w, true); run(mid.x, mid.y + mid.h, mid.w, true);
  run(mid.x, mid.y, mid.h, false); run(mid.x + mid.w, mid.y, mid.h, false);
  const ring = (q: number) => corners(mid).map(([cx, cy]) => `M${n(cx - q)} ${n(cy)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0z`).join("");
  return [
    fill(box(mid) + box(hole), paper),
    line(box(inset(hole, -w * 0.05)), color, w * 0.06, 0.8),
    line(box(mid), edge, t),
    fill(strands.join(""), color), line(shade.join(""), pale(color, 0.5), t * 0.09, 0.8),
    // Schnecken: dunkle Ringe zwischen hellen Windungen
    ...[0.6, 0.4, 0.2].flatMap((q) => [fill(ring(q * w), edge), fill(ring((q - 0.045) * w), color), line(ring((q - 0.12) * w), pale(color, 0.45), w * 0.035, 0.7)]),
  ];
}

/** Gezähnter Rand einer Briefmarke */
function stamp(r: Rect, hole: Rect, w: number, color: string, paper: string): Node[] {
  const side = (long: number) => { const c = pieces(long, w * 0.72, 3); return { c, s: long / c }; };
  const a = side(r.w), b = side(r.h), q = w * 0.2;
  const edge = (count: number, s: number, dx: number, dy: number) => Array.from({ length: count }, () => { const e = s / 2 - q; return `l${n(dx * e)} ${n(dy * e)}a${n(q)} ${n(q)} 0 0 0 ${n(dx * 2 * q)} ${n(dy * 2 * q)}l${n(dx * e)} ${n(dy * e)}`; }).join("");
  const outline = `M${n(r.x)} ${n(r.y)}${edge(a.c, a.s, 1, 0)}${edge(b.c, b.s, 0, 1)}${edge(a.c, a.s, -1, 0)}${edge(b.c, b.s, 0, -1)}Z`;
  return [fill(outline + box(hole), paper), line(outline, color, w * 0.035, 0.45), line(box(inset(hole, -w * 0.16)), color, w * 0.05, 0.8)];
}

/** Durchmesser der Rollen und seitlicher Rücksprung des Blatts, in Rahmenbreiten */
const ROLL = 1.35, SHEET = 0.5;
/** Alte Landkarte: vergilbtes Blatt mit ausgefransten Rändern, oben und unten noch eingerollt */
function scroll(r: Rect, hole: Rect, w: number, color: string, paper: string, id: string, aged: boolean): Node[] {
  const D = ROLL * w, sheet: Rect = { x: r.x + SHEET * w, y: r.y + D * 0.55, w: r.w - 2 * SHEET * w, h: r.h - 1.1 * D };
  const X = sheet.x + sheet.w;
  // Ausgefranster Rand: kleine Zacken, dazu ein paar tiefere Risse. `deep` rückt ihn nach innen.
  const count = pieces(sheet.h, w * 0.32, 8);
  const bite = (i: number, seed: number) => { const tear = noise(seed + i * 7) > 0.93 ? 0.32 : 0; return (noise(seed + i) * 0.16 + noise(seed + Math.floor(i / 4) + 300) * 0.14 + tear) * w; };
  const ragged = (deep: number) => {
    const at = (i: number) => sheet.y + (sheet.h * i) / count;
    const right = Array.from({ length: count + 1 }, (_, i) => [X - bite(i, 5) - deep * (0.7 + noise(i + 900) * 0.6), at(i)]);
    const left = Array.from({ length: count + 1 }, (_, i) => [sheet.x + bite(i, 77) + deep * (0.7 + noise(i + 700) * 0.6), at(i)]).reverse();
    return poly([...right, ...left]);
  };
  const burnt = mix(paper, color, 0.62), out: Node[] = [fill(ragged(0) + box(hole), burnt)];
  // Vom verbrannten Rand hellt das Pergament in Stufen auf.
  for (const [deep, t] of [[0.07, 0.42], [0.15, 0.27], [0.26, 0.15], [0.42, 0.06], [0.62, 0]] as const) out.push(fill(ragged(deep * w) + box(hole), mix(paper, color, t)));

  // Flecken und Fasern liegen nur auf dem Pergament, bei Karten auch in der Öffnung.
  const blot = (cx: number, cy: number, q: number, seed: number) => {
    const p = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 2 * Math.PI, l = q * (0.72 + noise(seed + i) * 0.5); return [cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.8]; });
    const m = (a: number[], b: number[]) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
    return `M${m(p[13], p[0])}${p.map((v, i) => `Q${n(v[0])} ${n(v[1])} ${m(v, p[(i + 1) % 14])}`).join("")}Z`;
  };
  if (aged) {
    out.push(fill(box(hole), paper, 0.2));
    // Vergilbter Saum: ineinanderliegende Ringe, nach außen dichter
    for (let i = 0; i < 16; i++) out.push(fill(box(hole) + blurred(inset(hole, w * (0.12 + i * 0.12)), w * 0.3, i * 50), color, 0.022));
    const spots = [[0.13, 0.2, 1.5], [0.82, 0.32, 1.1], [0.7, 0.84, 1.8], [0.28, 0.72, 0.9]];
    for (const [i, [fx, fy, q]] of spots.entries()) for (const s of [1, 0.88, 0.76, 0.64, 0.52]) out.push(fill(blot(hole.x + hole.w * fx, hole.y + hole.h * fy, q * w * s, i * 31), color, 0.02));
    // Knicke vom Zusammenfalten
    for (const f of [1 / 3, 2 / 3]) {
      const cx = hole.x + hole.w * f;
      out.push(line(`M${n(cx)} ${n(hole.y)}V${n(hole.y + hole.h)}`, dark(color, 0.2), w * 0.05, 0.16), line(`M${n(cx + w * 0.05)} ${n(hole.y)}V${n(hole.y + hole.h)}`, pale(paper, 0.6), w * 0.05, 0.4));
    }
  }
  // Kartenrand in Tinte: kräftige Linie, Gradleiste, feine Linie
  const ink = dark(color, 0.35), rim = inset(hole, -w * 0.2), ticks: string[] = [];
  const scale = (x: number, y: number, long: number, across: boolean) => {
    const c = 2 * pieces(long, w * 2.4, 1, 120) + 1, s = long / c;
    for (let i = 0; i < c; i += 2) ticks.push(across ? box({ x: x + i * s, y: y - w * 0.05, w: s, h: w * 0.1 }) : box({ x: x - w * 0.05, y: y + i * s, w: w * 0.1, h: s }));
  };
  const bar = inset(hole, -w * 0.12);
  scale(bar.x, bar.y, bar.w, true); scale(bar.x, bar.y + bar.h, bar.w, true); scale(bar.x, bar.y, bar.h, false); scale(bar.x + bar.w, bar.y, bar.h, false);
  out.push(line(box(inset(hole, -w * 0.02)), ink, w * 0.04), line(box(rim), ink, w * 0.05), fill(ticks.join(""), ink));

  // Schatten der Rollen auf dem Blatt
  for (let i = 0; i < 5; i++) {
    const d = w * (0.1 + i * 0.08), a = inset(sheet, w * 0.55, 0);
    out.push(fill(box({ ...a, y: r.y + D * 0.9, h: D * 0.1 + d }), dark(color, 0.6), 0.07), fill(box({ ...a, y: r.y + r.h - D - d * 0.5, h: D * 0.1 + d * 0.5 }), dark(color, 0.6), 0.06));
  }
  // Rollen: Verlauf rund um den Zylinder, an den Enden die Windungen des Papiers
  const cap = D * 0.2;
  const roll = (y: number, key: string, seed: number) => {
    const gid = `${id}-${key}`;
    const stops: [number, string][] = [[0, mix(paper, color, 0.55)], [0.16, mix(paper, color, 0.12)], [0.34, pale(paper, 0.35)], [0.55, mix(paper, color, 0.1)], [0.8, mix(paper, color, 0.5)], [1, mix(dark(paper, 0.25), color, 0.7)]];
    const x0 = r.x + cap, x1 = r.x + r.w - cap;
    const body = `M${n(x0)} ${n(y)}H${n(x1)}A${n(cap)} ${n(D / 2)} 0 0 1 ${n(x1)} ${n(y + D)}H${n(x0)}A${n(cap)} ${n(D / 2)} 0 0 1 ${n(x0)} ${n(y)}Z`;
    out.push(h("defs", {}, [h("linearGradient", { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, stops.map(([offset, c]) => h("stop", { offset, "stop-color": c })))]));
    out.push(h("path", { d: body, fill: `url(#${gid})`, stroke: mix(paper, color, 0.85), "stroke-width": n(w * 0.04) }));
    // Falten entlang der Rolle
    out.push(line([0.24, 0.47, 0.66, 0.79].map((f, i) => { const a = x0 + r.w * noise(seed + i + 20) * 0.35, b = x1 - r.w * noise(seed + i + 30) * 0.35; return `M${n(a)} ${n(y + D * f)}Q${n((a + b) / 2)} ${n(y + D * (f + 0.03))} ${n(b)} ${n(y + D * f)}`; }).join(""), color, w * 0.025, 0.4));
    for (const [cx, dir] of [[x0, -1], [x1, 1]]) {
      const cy = y + D / 2;
      out.push(h("ellipse", { cx: n(cx), cy: n(cy), rx: n(cap), ry: n(D / 2), fill: mix(paper, color, 0.3), stroke: mix(paper, color, 0.9), "stroke-width": n(w * 0.04) }));
      const spiral = Array.from({ length: 61 }, (_, i) => { const a = (i / 60) * 5 * Math.PI, l = 1 - (i / 60) * 0.86; return `${n(cx + dir * Math.sin(a) * cap * l)} ${n(cy + Math.cos(a) * (D / 2) * l)}`; });
      out.push(line(`M${spiral.join("L")}`, dark(color, 0.35), w * 0.045, 0.85));
      out.push(h("ellipse", { cx: n(cx), cy: n(cy), rx: n(cap * 0.16), ry: n(D * 0.08), fill: dark(color, 0.6) }));
    }
  };
  roll(r.y, "a", 210);
  roll(r.y + r.h - D, "b", 260);
  return out;
}

/** Rechteck mit unruhigem, weich gerundetem Rand */
function blurred(a: Rect, jitter: number, seed: number): string {
  const X = a.x + a.w, Y = a.y + a.h, nx = pieces(a.w, jitter * 4, 3, 40), ny = pieces(a.h, jitter * 4, 3, 40);
  const j = (i: number) => (noise(seed + i) - 0.5) * 2 * jitter;
  const p: number[][] = [];
  for (let i = 0; i < nx; i++) p.push([a.x + (a.w * (i + 0.5)) / nx, a.y + j(i)]);
  for (let i = 0; i < ny; i++) p.push([X + j(i + 100), a.y + (a.h * (i + 0.5)) / ny]);
  for (let i = nx - 1; i >= 0; i--) p.push([a.x + (a.w * (i + 0.5)) / nx, Y + j(i + 200)]);
  for (let i = ny - 1; i >= 0; i--) p.push([a.x + j(i + 300), a.y + (a.h * (i + 0.5)) / ny]);
  const m = (u: number[], v: number[]) => `${n((u[0] + v[0]) / 2)} ${n((u[1] + v[1]) / 2)}`;
  return `M${m(p.at(-1)!, p[0])}${p.map((v, i) => `Q${n(v[0])} ${n(v[1])} ${m(v, p[(i + 1) % p.length])}`).join("")}Z`;
}
