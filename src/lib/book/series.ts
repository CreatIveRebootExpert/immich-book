import { z } from "zod";
import { leftOut, visibleFaces } from "./blocked";
import type { Asset } from "./types";

/** So viele Sekunden dürfen zwischen zwei Aufnahmen einer Serie liegen. */
export const SERIES_GAP_S = 30;
/**
 * Ähnlich sind zwei Fotos, wenn die kleinen Graubilder bei bestem Versatz so stark zusammenhängen
 * und sich die Farbverteilungen so weit decken. Werte an einem Album mit 588 Fotos eingestellt.
 */
export const MIN_CORRELATION = 0.5;
export const MIN_COLOR_OVERLAP = 0.7;
export const THUMB = 32;
const SHIFT = 4;
/** Schärfen, die sich weniger unterscheiden, gelten als gleich. */
const EVEN = 0.9;

/**
 * Messwerte eines Fotos: Graubild (THUMB × THUMB) und Farbverteilung (64 Fächer, Summe 255) als Base64,
 * dazu die Schärfe des ganzen Bilds und der Gesichter. Sie gehören nicht ins gespeicherte Buch.
 */
export type Look = { gray: string; colors: string; sharp: number; face: number | null };
export type Measured = Asset & { look?: Look };

export const seriesSettingsSchema = z.object({
  off: z.boolean().default(false),
  /** Von Hand gewählt: true behält ein Foto, false lässt es weg */
  picks: z.record(z.uuid(), z.boolean()).default({}),
});
export type SeriesSettings = z.infer<typeof seriesSettingsSchema>;

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Höchste Korrelation über kleine Verschiebungen: Zwischen zwei Aufnahmen bewegt sich die Kamera. */
function correlation(a: Uint8Array, b: Uint8Array): number {
  let best = -1;
  for (let dy = -SHIFT; dy <= SHIFT; dy++)
    for (let dx = -SHIFT; dx <= SHIFT; dx++) {
      let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let y = Math.max(0, -dy); y < Math.min(THUMB, THUMB - dy); y++)
        for (let x = Math.max(0, -dx); x < Math.min(THUMB, THUMB - dx); x++) {
          const p = a[y * THUMB + x], q = b[(y + dy) * THUMB + x + dx];
          n++; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
        }
      const spread = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
      // Zwei einfarbige Flächen sind gleich, sofern auch die Farben passen.
      best = Math.max(best, spread > 0 ? (sab - (sa * sb) / n) / Math.sqrt(spread) : saa * n === sa * sa && sbb * n === sb * sb ? 1 : 0);
    }
  return best;
}

export function similar(a: Look, b: Look): boolean {
  const y = bytes(b.colors);
  const overlap = bytes(a.colors).reduce((sum, v, i) => sum + Math.min(v, y[i]), 0) / 255;
  return overlap >= MIN_COLOR_OVERLAP && correlation(bytes(a.gray), bytes(b.gray)) >= MIN_CORRELATION;
}

const time = (a: Asset) => Date.parse(a.takenAt) || 0;

/** Ähnliche Fotos kurz nacheinander; wechseln sich zwei Motive ab, entstehen zwei Serien. */
function group(assets: Measured[]): Measured[][] {
  const groups: Measured[][] = [];
  const byDuplicate = new Map<string, Measured[]>();
  let open: Measured[][] = [];
  for (const a of [...assets].sort((x, y) => x.takenAt.localeCompare(y.takenAt))) {
    open = open.filter((g) => time(a) - time(g.at(-1)!) <= SERIES_GAP_S * 1000);
    const found = (a.duplicateId ? byDuplicate.get(a.duplicateId) : undefined)
      ?? (a.look ? open.find((g) => g.slice(-3).some((b) => b.look && similar(a.look!, b.look))) : undefined);
    const list = found ?? [];
    list.push(a);
    if (!found) { groups.push(list); open.push(list); }
    if (a.duplicateId) byDuplicate.set(a.duplicateId, list);
  }
  return groups;
}

/** Favorit und Bewertung zuerst, dann die Schärfe, vor allem die der Gesichter; bei Gleichstand mehr Gesichter. */
function best(list: Measured[]): Measured {
  const liked = (a: Asset) => (a.favorite ? 10 : 0) + (a.rating ?? 0);
  const top = Math.max(...list.map(liked));
  let pool = list.filter((a) => liked(a) === top);
  // Gesichtsschärfe nur vergleichen, wenn alle eine haben.
  const faces = pool.every((a) => a.look?.face != null);
  const sharp = (a: Measured) => (faces ? a.look!.face! : (a.look?.sharp ?? 0));
  const sharpest = Math.max(...pool.map(sharp));
  pool = pool.filter((a) => sharp(a) >= sharpest * EVEN);
  const rank = (a: Measured) => visibleFaces(a).length * 1e12 + sharp(a) * 1e6 + (a.width * a.height) / 1e6;
  return pool.reduce((x, y) => (rank(y) > rank(x) ? y : x));
}

/** Vermerkt an jedem Foto einer Serie, ob es ins Buch soll, und lässt die Messwerte weg. */
export function markSeries(assets: Measured[], picks: Record<string, boolean> = {}): Asset[] {
  const marks = new Map<string, NonNullable<Asset["series"]>>();
  for (const list of group(assets)) {
    if (list.length < 2) continue;
    const allowed = list.filter((a) => !leftOut(a));
    const winner = allowed.length ? best(allowed).id : null;
    for (const a of list) marks.set(a.id, { id: list[0].id, auto: a.id === winner, keep: picks[a.id] ?? a.id === winner });
  }
  return assets.map((asset) => {
    const a: Measured = { ...asset };
    delete a.look;
    delete a.series;
    const mark = marks.get(a.id);
    return mark ? { ...a, series: mark } : a;
  });
}

export const outOfSeries = (a: Asset) => !!a.series && !a.series.keep;
