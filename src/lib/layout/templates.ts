import type { Rect } from "../book/geometry";

export type TextRole = "title" | "caption";
/** Aufteilung als Baum: die Abstände setzt erst der Solver, sie sind dadurch immer exakt eingehalten. */
export type Cell = "photo" | { text: TextRole } | { dir: "row" | "col"; cells: Cell[]; weights: number[] };
export type Template = { id: string; name: string; photos: number; texts: TextRole[]; area: "safe" | "bleed"; tree: Cell; rows?: number[]; /** nur in der abwechslungsreichen Anordnung */ mosaic?: boolean };

const P: Cell = "photo";
const row = (cells: Cell[], weights = cells.map(() => 1)): Cell => ({ dir: "row", cells, weights });
const col = (cells: Cell[], weights = cells.map(() => 1)): Cell => ({ dir: "col", cells, weights });
const T: Cell = { text: "title" };
const C: Cell = { text: "caption" };

const count = (c: Cell): number => (c === "photo" ? 1 : "text" in c ? 0 : c.cells.reduce((s, x) => s + count(x), 0));
const texts = (c: Cell): TextRole[] => (c === "photo" ? [] : "text" in c ? [c.text] : c.cells.flatMap(texts));
const t = (id: string, name: string, tree: Cell, area: Template["area"] = "safe"): Template => ({ id, name, tree, area, photos: count(tree), texts: texts(tree) });

/** Randlos mit mehreren Fotos, für die abwechslungsreiche Anordnung */
const m = (id: string, name: string, tree: Cell): Template => ({ ...t(`mosaic-${id}`, `Randlos: ${name}`, tree, "bleed"), mosaic: true });

/** Blocksatz für Fotos: Jede Reihe behält die Seitenverhältnisse, es wird nichts beschnitten. */
const n = (rows: number[], caption = false): Template => {
  const tree = col([...rows.map((k) => row(Array<Cell>(k).fill(P))), ...(caption ? [C] : [])]);
  return { ...t(`natural-${rows.join("-")}${caption ? "-caption" : ""}`, `Unbeschnitten ${rows.join(" + ")}${caption ? " mit Bildtext" : ""}`, tree), rows };
};

export const TEMPLATES: Template[] = [
  t("full", "Ganzseitig randlos", P, "bleed"),
  t("one", "Ein Foto mit Rand", P),
  t("one-caption", "Ein Foto mit Bildtext", col([P, C])),
  t("title-one", "Titel über Foto", col([T, P])),
  t("title-only", "Nur Titel", T),
  t("two-rows", "Zwei übereinander", col([P, P])),
  t("two-cols", "Zwei nebeneinander", row([P, P])),
  t("two-big-small", "Groß oben, klein unten", col([P, P], [2, 1])),
  t("two-caption", "Zwei mit Bildtext", col([P, P, C])),
  t("three-top", "Eins oben, zwei unten", col([P, row([P, P])], [3, 2])),
  t("three-bottom", "Zwei oben, eins unten", col([row([P, P]), P], [2, 3])),
  t("three-left", "Hochformat links, zwei rechts", row([P, col([P, P])], [3, 2])),
  t("three-right", "Zwei links, Hochformat rechts", row([col([P, P]), P], [2, 3])),
  t("three-caption", "Drei mit Bildtext", col([P, row([P, P]), C], [3, 2, 1])),
  t("four-grid", "Vier im Raster", col([row([P, P]), row([P, P])])),
  t("four-top", "Eins oben, drei unten", col([P, row([P, P, P])], [2, 1])),
  t("four-left", "Eins links, drei rechts", row([P, col([P, P, P])], [2, 1])),
  t("four-brick", "Versetzte Reihen", col([row([P, P], [3, 2]), row([P, P], [2, 3])])),
  t("four-title", "Titel und vier Fotos", col([T, row([P, P]), row([P, P])])),
  t("five-top", "Zwei oben, drei unten", col([row([P, P]), row([P, P, P])], [3, 2])),
  t("five-center", "Breites Foto in der Mitte", col([row([P, P]), P, row([P, P])], [2, 3, 2])),
  t("six-grid", "Sechs in drei Reihen", col([row([P, P]), row([P, P]), row([P, P])])),
  t("six-wide", "Sechs in zwei Reihen", col([row([P, P, P]), row([P, P, P])])),
  t("six-hero", "Eins groß, fünf klein", col([row([P, col([P, P])], [2, 1]), row([P, P, P])], [2, 1])),
  t("seven", "Zwei, drei, zwei", col([row([P, P]), row([P, P, P]), row([P, P])], [3, 2, 3])),
  t("eight", "Acht im Raster", col([row([P, P]), row([P, P]), row([P, P]), row([P, P])])),
  t("nine", "Neun im Raster", col([row([P, P, P]), row([P, P, P]), row([P, P, P])])),
  ...[[1], [2], [1, 1], [1, 2], [2, 1], [3], [2, 2], [1, 3], [3, 1], [2, 3], [3, 2], [1, 2, 2], [2, 2, 2], [3, 3], [2, 3, 2], [3, 2, 3], [3, 3, 3]].map((r) => n(r)),
  ...[[1], [2], [1, 2], [2, 2]].map((r) => n(r, true)),
  // Randlose Mosaike: ein großes Bild, die übrigen daneben oder darunter
  m("2", "groß und schmal", col([P, P], [3, 2])),
  m("3-top", "eins oben, zwei unten", col([P, row([P, P])], [3, 2])),
  m("3-side", "eins groß, zwei daneben", row([P, col([P, P])], [3, 2])),
  m("4-top", "eins oben, drei unten", col([P, row([P, P, P])], [2, 1])),
  m("4-side", "eins groß, drei daneben", row([P, col([P, P, P])], [2, 1])),
  m("5", "zwei groß, drei klein", col([row([P, P], [3, 2]), row([P, P, P])], [3, 2])),
];
export const MAX_PHOTOS = Math.max(...TEMPLATES.map((x) => x.photos));
export const templateById = (id: string) => TEMPLATES.find((x) => x.id === id);

const TEXT_SHARE: Record<TextRole, number> = { title: 0.16, caption: 0.09 };

/** Rahmen in Lesereihenfolge. Textzeilen erhalten eine feste Höhe, Fotos teilen sich den Rest. */
export function slots(tpl: Template, area: Rect, gap: number, ratios?: number[]): { photos: Rect[]; texts: { role: TextRole; rect: Rect }[] } {
  const photos: Rect[] = [];
  const out: { role: TextRole; rect: Rect }[] = [];
  if (tpl.rows) {
    const textH = tpl.texts.length ? Math.max(10, area.h * TEXT_SHARE.caption) : 0;
    const room = area.h - (textH ? textH + gap : 0);
    let at = 0;
    const lines = tpl.rows.map((k) => Array.from({ length: k }, () => ratios?.[at++] ?? 1.5));
    const sum = lines.map((l) => l.reduce((a, b) => a + b, 0));
    // Höhe jeder Reihe bei Breite w: (w - Lücken) / Summe der Seitenverhältnisse
    const inv = sum.reduce((a, s) => a + 1 / s, 0);
    const gaps = lines.reduce((a, l, i) => a + ((l.length - 1) * gap) / sum[i], 0);
    const w = Math.min(area.w, (room - gap * (lines.length - 1) + gaps) / inv);
    const hs = lines.map((l, i) => (w - gap * (l.length - 1)) / sum[i]);
    const total = hs.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);
    let y = area.y + (room - total) / 2;
    lines.forEach((l, i) => {
      let x = area.x + (area.w - w) / 2;
      for (const ratio of l) { photos.push({ x, y, w: hs[i] * ratio, h: hs[i] }); x += hs[i] * ratio + gap; }
      y += hs[i] + gap;
    });
    if (textH) out.push({ role: "caption", rect: { x: area.x, y, w: area.w, h: textH } });
    return { photos, texts: out };
  }
  const walk = (c: Cell, r: Rect) => {
    if (c === "photo") return void photos.push(r);
    if ("text" in c) return void out.push({ role: c.text, rect: r });
    const horizontal = c.dir === "row";
    const total = (horizontal ? r.w : r.h) - gap * (c.cells.length - 1);
    const fixed = c.cells.map((x) => (!horizontal && x !== "photo" && "text" in x ? Math.max(10, area.h * TEXT_SHARE[x.text]) : 0));
    const free = total - fixed.reduce((a, b) => a + b, 0);
    const weight = c.cells.reduce((s, _x, i) => s + (fixed[i] ? 0 : c.weights[i]), 0);
    let at = horizontal ? r.x : r.y;
    c.cells.forEach((x, i) => {
      const len = fixed[i] || (free * c.weights[i]) / weight;
      walk(x, horizontal ? { ...r, x: at, w: len } : { ...r, y: at, h: len });
      at += len + gap;
    });
  };
  walk(tpl.tree, area);
  return { photos, texts: out };
}
