import { TRANSPORT } from "./transport";

/** Eine Zierform als reine Pfaddaten. Farbe und Größe bestimmt erst das Element auf der Seite. */
export type ArtPart = { d: string; m?: number[]; evenodd?: boolean; stroke?: number };
export type Art = { name: string; w: number; h: number; parts: ArtPart[] };

type P = [number, number];
const n = (v: number) => Math.round(v * 100) / 100;
const rad = (deg: number) => (deg * Math.PI) / 180;
const polar = (p: P, a: number, r: number): P => [p[0] + Math.cos(rad(a)) * r, p[1] + Math.sin(rad(a)) * r];

/** Sammelt Pfade samt ihrer Ausdehnung und legt sie am Ende an den Nullpunkt. */
class Pen {
  private parts: { cmds: [string, P[]][]; stroke?: number }[] = [];
  private open(stroke?: number) {
    const last = this.parts.at(-1);
    if (last && last.stroke === stroke) return last;
    const next = { cmds: [] as [string, P[]][], stroke };
    this.parts.push(next);
    return next;
  }
  path(cmds: [string, P[]][], stroke?: number) { this.open(stroke).cmds.push(...cmds); return this; }
  poly(points: P[], stroke?: number) { return this.path([["M", [points[0]]], ...points.slice(1).map((p): [string, P[]] => ["L", [p]]), ["Z", []]], stroke); }
  /** Schmales Blatt von `from` in Richtung `angle`; `bend` krümmt es, `width` ist die größte Breite. */
  leaf(from: P, angle: number, length: number, width: number, bend = 0) {
    const tip = polar(from, angle + bend, length);
    const mid = polar(from, angle, length * 0.5);
    return this.path([["M", [from]], ["Q", [polar(mid, angle - 90, width), tip]], ["Q", [polar(mid, angle + 90, width), from]], ["Z", []]]);
  }
  /** Rundes Blatt aus vier Bögen */
  oval(c: P, rx: number, ry: number, angle = 0, stroke?: number) {
    const k = 0.5523;
    const at = (x: number, y: number): P => [c[0] + x * rx * Math.cos(rad(angle)) - y * ry * Math.sin(rad(angle)), c[1] + x * rx * Math.sin(rad(angle)) + y * ry * Math.cos(rad(angle))];
    return this.path([["M", [at(1, 0)]], ["C", [at(1, k), at(k, 1), at(0, 1)]], ["C", [at(-k, 1), at(-1, k), at(-1, 0)]], ["C", [at(-1, -k), at(-k, -1), at(0, -1)]], ["C", [at(k, -1), at(1, -k), at(1, 0)]], ["Z", []]], stroke);
  }
  /** Stiel mit nach oben abnehmender Dicke entlang einer Kurve */
  stem(curve: (t: number) => P, from: number, to: number) {
    const left: P[] = [], right: P[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, p = curve(t), a = heading(curve, t), r = (from + (to - from) * t) / 2;
      left.push(polar(p, a - 90, r)); right.unshift(polar(p, a + 90, r));
    }
    return this.poly([...left, ...right]);
  }
  done(name: string): Art {
    const all = this.parts.flatMap((p) => p.cmds.flatMap(([, q]) => q.map((x) => ({ x, r: (p.stroke ?? 0) / 2 }))));
    const x0 = Math.min(...all.map((a) => a.x[0] - a.r)), y0 = Math.min(...all.map((a) => a.x[1] - a.r));
    return {
      name, w: n(Math.max(...all.map((a) => a.x[0] + a.r)) - x0), h: n(Math.max(...all.map((a) => a.x[1] + a.r)) - y0),
      parts: this.parts.map((p) => ({ d: p.cmds.map(([c, q]) => c + q.map((x) => `${n(x[0] - x0)} ${n(x[1] - y0)}`).join(" ")).join(""), ...(p.stroke ? { stroke: p.stroke } : {}) })),
    };
  }
}
const bezier = (a: P, b: P, c: P) => (t: number): P => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * c[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * c[1]];
const heading = (f: (t: number) => P, t: number) => { const a = f(Math.max(0, t - 0.01)), b = f(Math.min(1, t + 0.01)); return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; };

function palm() {
  const p = new Pen(), c = bezier([0, 0], [62, 12], [100, 92]);
  p.stem(c, 1.5, 0.3);
  const N = 40;
  for (let i = 0; i < N; i++) {
    const t = 0.05 + (i / (N - 1)) * 0.94, len = 46 * Math.sin(Math.PI * (0.16 + 0.8 * t)) ** 0.8 + 3, a = heading(c, t), wide = 1.9 - 0.9 * t;
    // Die untere Seite hängt länger, wie bei einem Wedel im Wind.
    p.leaf(c(t), a + 58 - 26 * t, len * 1.12, wide, 7 + ((i * 7) % 5));
    p.leaf(c(t), a - 52 + 26 * t, len * 0.72, wide, 14 + ((i * 5) % 6));
  }
  return p.done("Palmwedel");
}
function fern() {
  const p = new Pen(), c = bezier([0, 100], [8, 45], [48, 0]);
  p.stem(c, 1.3, 0.3);
  for (let i = 0; i < 24; i++) {
    const t = 0.08 + i * 0.0385, len = 27 * (1 - t) ** 0.8 + 2, a = heading(c, t);
    for (const s of [-1, 1]) p.leaf(c(t), a + s * 62, len, len * 0.13 + 0.5, -s * 16);
  }
  return p.done("Farn");
}
function twig(name: string, count: number, round: boolean) {
  const p = new Pen(), c = bezier([0, 60], [45, 58], [100, 8]);
  p.stem(c, 1.3, 0.5);
  for (let i = 0; i < count; i++) {
    const t = 0.1 + (i / (count - 1)) * 0.86, a = heading(c, t), s = i % 2 ? 1 : -1, size = 1 - 0.45 * t;
    if (round) { const at = polar(c(t), a + s * 60, 10 * size + 1); p.oval(at, 10 * size, 8.4 * size, a + s * 60); }
    else p.leaf(c(t), a + s * 40, 24 * size + 4, 4.6 * size + 0.8, -s * 8);
  }
  p.leaf(c(0.98), heading(c, 1), round ? 9 : 14, 3);
  return p.done(name);
}
function wreath() {
  const p = new Pen();
  for (const s of [-1, 1]) {
    const c = (t: number): P => { const a = 90 + s * (8 + t * 152); return [Math.cos(rad(a)) * 50, Math.sin(rad(a)) * 50]; };
    p.stem(c, 1, 0.4);
    for (let i = 0; i < 17; i++) {
      const t = 0.03 + i * 0.058, a = heading(c, t);
      p.leaf(c(t), a - 34, 14 - 5 * t, 2.8, 6); p.leaf(c(t), a + 34, 14 - 5 * t, 2.8, -6);
    }
  }
  return p.done("Kranz");
}
function grass() {
  const p = new Pen();
  [[-34, 62], [-22, 84], [-12, 70], [-5, 100], [6, 88], [14, 66], [24, 92], [36, 58]].forEach(([lean, h], i) => p.leaf([i * 6, 100], -90 + lean * 0.35, h, 1.8, lean * 0.45));
  return p.done("Gräser");
}
function blossom(p: Pen, c: P, r: number, turn = 0) {
  for (let i = 0; i < 5; i++) {
    const a = turn - 90 + i * 72, tip = polar(c, a, r * 0.82);
    p.path([["M", [polar(c, a, r * 0.1)]], ["C", [polar(c, a - 40, r * 0.5), polar(c, a - 36, r * 0.95), polar(c, a - 10, r)]], ["L", [tip]], ["L", [polar(c, a + 10, r)]], ["C", [polar(c, a + 36, r * 0.95), polar(c, a + 40, r * 0.5), polar(c, a, r * 0.1)]], ["Z", []]]);
  }
}
function flower() { const p = new Pen(); blossom(p, [50, 50], 50); return p.done("Kirschblüte"); }
function blossomBranch() {
  const p = new Pen(), c = bezier([0, 70], [50, 62], [118, 6]), side = bezier(c(0.42), [62, 78], [92, 74]);
  p.stem(c, 2.6, 0.7).stem(side, 1.4, 0.5);
  ([[0.2, -9, 9, 10], [0.45, -10, 11, 40], [0.62, 9, 9, 65], [0.8, -8, 10, 5], [0.99, 0, 8.5, 30]] as const).forEach(([t, off, r, turn]) => blossom(p, polar(c(t), heading(c, t) + 90, off), r, turn));
  blossom(p, side(1), 9.5, 20); p.oval(side(0.55), 2.4, 1.9, 20); p.oval(polar(c(0.9), 60, 6), 2.2, 1.8);
  return p.done("Blütenzweig");
}
function waves() {
  const p = new Pen();
  for (let j = 0; j < 3; j++) {
    const cmds: [string, P[]][] = [["M", [[j * 6, j * 9]]]];
    for (let i = 0; i < 5; i++) { const x = j * 6 + i * 20; cmds.push(["C", [[x + 5, j * 9 - 7], [x + 8, j * 9 - 7], [x + 11, j * 9]]], ["C", [[x + 14, j * 9 + 4], [x + 17, j * 9 + 4], [x + 20, j * 9]]]); }
    p.path(cmds, 1.4);
  }
  return p.done("Wellen");
}
function sun() {
  const p = new Pen().oval([50, 50], 20, 20);
  for (let i = 0; i < 16; i++) p.leaf(polar([50, 50], i * 22.5, 25), i * 22.5, i % 2 ? 15 : 25, 1.8);
  return p.done("Sonne");
}
function mountains() {
  return new Pen().poly([[0, 60], [30, 14], [42, 32], [60, 4], [100, 60]]).path([["M", [[-10, 66]]], ["L", [[110, 66]]]], 1.2).done("Berge");
}
function torii() {
  return new Pen()
    .path([["M", [[0, 6]]], ["Q", [[50, 15], [100, 6]]], ["L", [[98, 15]]], ["Q", [[50, 22], [2, 15]]], ["Z", []]])
    .poly([[12, 32], [88, 32], [88, 39], [12, 39]]).poly([[46, 19], [54, 19], [54, 32], [46, 32]])
    .poly([[20, 18], [28, 19], [25, 96], [15, 96]]).poly([[72, 19], [80, 18], [85, 96], [75, 96]]).done("Torii");
}
function plane() {
  const p = new Pen().poly([[100, 0], [52, 22], [70, 28]]).poly([[100, 0], [73, 30], [84, 41]]).poly([[70, 30.5], [71, 42], [76, 35]]);
  const c = bezier([0, 62], [26, 84], [62, 38]);
  for (let i = 0; i < 11; i++) p.path([["M", [c(i / 11)]], ["L", [c(i / 11 + 0.045)]]], 1.2);
  return p.done("Papierflieger");
}
function compass() {
  const p = new Pen().oval([50, 50], 34, 34, 0, 0.9).oval([50, 50], 30.5, 30.5, 0, 0.5);
  for (let i = 0; i < 8; i++) { const a = i * 45, r = i % 2 ? 24 : 50; p.poly([polar([50, 50], a, r), polar([50, 50], a + (i % 2 ? 24 : 45), i % 2 ? 7 : 8.5), [50, 50], polar([50, 50], a - (i % 2 ? 24 : 45), i % 2 ? 7 : 8.5)]); }
  return p.done("Kompass");
}
const heart = () => new Pen().path([["M", [[50, 90]]], ["C", [[-28, 38], [18, -18], [50, 22]]], ["C", [[82, -18], [128, 38], [50, 90]]], ["Z", []]]).done("Herz");
const star = () => new Pen().poly(Array.from({ length: 10 }, (_, i) => polar([50, 50], i * 36 - 90, i % 2 ? 20 : 50))).done("Stern");
function flourish() {
  const p = new Pen().poly([[100, 9], [104, 14], [100, 19], [96, 14]]);
  for (const s of [-1, 1]) {
    const x = (v: number): number => 100 + s * v;
    p.path([["M", [[x(9), 14]]], ["C", [[x(34), 14], [x(40), -4], [x(56), 5]]], ["C", [[x(66), 11], [x(55), 22], [x(48), 15]]]], 1).path([["M", [[x(9), 14]]], ["C", [[x(42), 14], [x(62), 22], [x(98), 14]]]], 1);
  }
  return p.done("Schnörkel");
}
function divider() {
  const p = new Pen();
  for (const s of [-1, 1]) { p.path([["M", [[60 + s * 8, 8]]], ["L", [[60 + s * 60, 8]]]], 0.5); p.leaf([60 + s * 1.5, 8], s < 0 ? 210 : -30, 9, 2.4); p.leaf([60 + s * 1.5, 8], s < 0 ? 150 : 30, 9, 2.4); }
  return p.oval([60, 8], 1.2, 1.2).done("Zierlinie");
}
function corner() {
  return new Pen().path([["M", [[0, 80]]], ["L", [[0, 0]]], ["L", [[80, 0]]]], 1).path([["M", [[5, 60]]], ["L", [[5, 5]]], ["L", [[60, 5]]]], 0.6)
    .path([["M", [[5, 24]]], ["C", [[24, 24], [24, 5], [12, 11]]]], 0.8).path([["M", [[24, 5]]], ["C", [[24, 24], [5, 24], [11, 12]]]], 0.8).done("Ecke");
}

export const ORNAMENTS: Record<string, Art> = {
  palm: palm(), fern: fern(), olive: twig("Olivenzweig", 15, false), eucalyptus: twig("Eukalyptus", 13, true), wreath: wreath(), grass: grass(), blossom: flower(), "blossom-branch": blossomBranch(),
  waves: waves(), sun: sun(), mountains: mountains(), torii: torii(), plane: plane(), compass: compass(), heart: heart(), star: star(), flourish: flourish(), divider: divider(), corner: corner(),
  ...TRANSPORT,
};
export const artOf = (el: { ornament: string; art: Art | null }): Art | undefined => el.art ?? ORNAMENTS[el.ornament];
