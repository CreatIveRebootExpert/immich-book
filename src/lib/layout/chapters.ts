import { shownSize, visibleFaces } from "../book/blocked";
import { pagePrint } from "../book/geometry";
import type { Asset, Element, Page, PrintSettings } from "../book/types";
import type { TravelMode } from "../book/trip";
import { designById, placeDesign, type DesignTexts } from "../design/layouts";
import type { GetMetrics } from "../render/text";
import { candidates, pickCover, templatePage, usable, withoutDuplicates, type AutoInput } from "./solver";
import { averagePerPage, enough, fillRhythm, type Variety } from "./rhythm";

export type { Variety } from "./rhythm";

/** Eine Pause dieser Länge beginnt ein neues Kapitel. */
export const CHAPTER_GAP_HOURS = 6;
/** Nach einem Ortswechsel genügt diese Pause. */
export const MOVE_GAP_HOURS = 1;
export const MIN_CHAPTER_PHOTOS = 5;
export const PAGES_PER_CHAPTER = 4;

const hours = (a: Asset, b: Asset) => Math.max(0, (Date.parse(b.takenAt) - Date.parse(a.takenAt)) / 3.6e6 || 0);

/**
 * Teilt zeitlich sortierte Fotos in höchstens `max` Kapitel. Die stärksten Grenzen gewinnen,
 * jedes Kapitel behält mindestens MIN_CHAPTER_PHOTOS Fotos.
 */
export function detectChapters(photos: Asset[], max: number): Asset[][] {
  const found: { at: number; score: number }[] = [];
  let place = photos[0]?.place ?? null;
  for (let i = 1; i < photos.length; i++) {
    const gap = hours(photos[i - 1], photos[i]);
    const moved = !!photos[i].place && !!place && photos[i].place !== place;
    if (gap >= CHAPTER_GAP_HOURS || (moved && gap >= MOVE_GAP_HOURS)) found.push({ at: i, score: Math.log2(1 + gap) + (moved ? 3 : 0) });
    place = photos[i].place ?? place;
  }
  const cuts = [0, photos.length];
  for (const { at } of found.sort((a, b) => b.score - a.score || a.at - b.at)) {
    if (cuts.length - 1 >= max) break;
    if (cuts.every((c) => Math.abs(c - at) >= MIN_CHAPTER_PHOTOS)) cuts.push(at);
  }
  cuts.sort((a, b) => a - b);
  return cuts.slice(1).map((end, i) => photos.slice(cuts[i], end));
}

/** Verteilt die Fotoseiten: jeweils dorthin, wo sich die meisten Fotos eine Seite teilen, nie mehr Seiten als Fotos. */
export function sharePages(photos: number[], pages: number): number[] {
  const out = photos.map((n) => Math.min(1, n));
  for (let left = pages - out.reduce((a, b) => a + b, 0); left > 0; left--) {
    let best = -1;
    photos.forEach((n, i) => { if (out[i] < n && (best < 0 || n / out[i] > photos[best] / out[best])) best = i; });
    if (best < 0) break;
    out[best]++;
  }
  return out;
}

const DAY = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
const range = (format: Intl.DateTimeFormat, from: string, to: string) => {
  const a = new Date(`${from}T12:00:00Z`), b = new Date(`${to}T12:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return "";
  // Nicht jede Schrift kennt das schmale Leerzeichen.
  return format.formatRange(a, b).replace(/\u2009/g, " ");
};

/** „12.–14. Juli 2026“ für zeitlich sortierte Fotos */
export const dateRange = (photos: Asset[]) => (photos.length ? range(DAY, photos[0].takenAt.slice(0, 10), photos.at(-1)!.takenAt.slice(0, 10)) : "");

function headline(photos: Asset[]): { place: string | null; overline: string; title: string } {
  const count = new Map<string, number>();
  for (const p of photos) if (p.place) count.set(p.place, (count.get(p.place) ?? 0) + 1);
  const place = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  if (place) return { place, overline: dateRange(photos), title: place.split(",")[0] };
  const from = photos[0].takenAt.slice(0, 10), to = photos.at(-1)!.takenAt.slice(0, 10);
  return { place, overline: from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)}–${to.slice(0, 4)}`, title: range(SHORT, from, to) };
}

/** Großes Bild oben bevorzugt quer, dazu das nächstbeste für das Sofortbild; zu kleine Fotos zuletzt */
function heroes(photos: Asset[], print: PrintSettings): Asset[] {
  if (photos.length < 2) return photos;
  const score = (a: Asset) => (a.favorite ? 8 : 0) + (a.rating ?? 0) + (visibleFaces(a).length ? 2 : 0);
  const best = (list: Asset[], extra: (a: Asset) => number) => list.reduce((x, y) => (score(y) + extra(y) > score(x) + extra(x) ? y : x));
  const big = best(photos, (a) => (shownSize(a).width > shownSize(a).height ? 4 : 0) + 100 * enough(a, print.width + 2 * print.bleed, print.height / 2 + print.bleed, print));
  return [big, best(photos.filter((a) => a !== big), (a) => 100 * enough(a, print.width * 0.35, print.width * 0.35, print))];
}

/** So viele Innenseiten braucht es, damit alle Fotos samt großen Bildern Platz haben. */
export function suggestPages(photos: Asset[], variety: Variety, perPage: number, multiple: number, chapters = true): number {
  const list = withoutDuplicates(usable(photos)).sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  const each = averagePerPage(variety, perPage);
  const found = chapters ? detectChapters(list, Math.floor(list.length / each / PAGES_PER_CHAPTER)).length : 1;
  const openers = found < 2 ? 0 : found;
  return roundPages(1 + openers + Math.ceil(Math.max(0, list.length - 1 - 2 * openers) / each), multiple);
}
const roundPages = (pages: number, multiple: number) => Math.min(Math.floor(300 / multiple) * multiple, Math.max(multiple, Math.ceil(pages / multiple) * multiple));
/** Wie suggestPages für feste Kapitel, dazu die Seite mit der Route */
export const suggestGroupPages = (groups: { photos: unknown[] }[], route: boolean, variety: Variety, perPage: number, multiple: number) =>
  roundPages(1 + Number(route) + groups.reduce((n, g) => n + 1 + Math.ceil(Math.max(0, g.photos.length - 2) / averagePerPage(variety, perPage)), 0), multiple);

export type CoverSetup = { design: "title-photo" | "title-ornament" | "simple"; photo?: string | null; overline?: string; subtitle?: string };
export type ChapterTexts = Record<string, { title?: string; body?: string }>;
export type Chapter = { /** Kennung des ersten Fotos, bleibt bei anderer Seitenzahl gleich */ id: string; page: number; assets: Asset[]; place: string | null; overline: string; title: string };
/** Vorgegebenes Kapitel; `photos` enthält auch das Titelfoto und Fotos, die dann keinen Platz finden. */
export type Group = { id: string; title: string; photos: Asset[]; /** Verkehrsmittel der Anreise */ icon?: TravelMode };
export type ArrangeInput = AutoInput & { /** Ohne Angabe erkennt der Code die Kapitel selbst. */ chapters?: boolean | Group[]; /** Zeichnet die erste Innenseite, etwa die Reiseroute */ intro?: (index: number) => Element[]; texts?: ChapterTexts; cover?: CoverSetup; metrics?: GetMetrics; variety?: Variety };
export type Arranged = { pages: Page[]; omitted: number; chapters: Chapter[]; /** Seite aus `intro` */ intro: number | null; /** Seiten, auf denen ein Text nicht ganz passt */ tight: number[] };

/**
 * Wie autoLayout, zusätzlich mit gestalteter Titelseite und je Kapitel einer Kapitelseite.
 * Die Aufteilung hängt nur von Fotos und Seiten ab, nie von den Texten.
 */
export function arrangeBook(o: ArrangeInput): Arranged {
  const { slots, duplicates, ...found } = candidates(o);
  let { photos } = found;
  let pages = [...o.pages];
  const tight: number[] = [];
  const design = (index: number, id: string, list: Asset[], texts: DesignTexts, icon?: TravelMode) => {
    const r = placeDesign({ pages, print: o.print, style: o.style }, index, { design: designById(id)!, photos: list, texts, icon, makeId: o.makeId, metrics: o.metrics });
    pages = r.pages;
    if (r.tight.length) tight.push(index);
  };

  const given = Array.isArray(o.chapters) ? o.chapters : null;
  // Das einzige Foto eines vorgegebenen Kapitels bleibt dort, auch wenn es auf dem Titel steht.
  const alone = new Set(given?.flatMap((g) => { const own = g.photos.filter((p) => photos.includes(p)); return own.length === 1 ? own : []; }));
  if (slots.length > 1 && slots[0] === 0 && photos.length) {
    const cover = o.cover ?? { design: "simple" as const };
    const print = pagePrint(o.print, 0);
    const free = photos.some((p) => !alone.has(p)) ? photos.filter((p) => !alone.has(p)) : photos;
    const large = free.filter((p) => enough(p, print.width, print.height * 0.62, print) === 1);
    const picked = photos.find((p) => p.id === cover.photo) ?? pickCover(cover.design === "title-photo" && large.length ? large : free);
    if (cover.design === "simple") templatePage(o, pages, 0, [picked], { title: o.title });
    else design(0, cover.design, cover.design === "title-photo" ? [picked] : [], { title: o.title, overline: cover.overline, subtitle: cover.subtitle });
    if (cover.design !== "title-ornament") photos = photos.filter((p) => p !== picked || alone.has(p));
    slots.shift();
  }

  const intro = o.intro && slots.length ? slots.shift()! : null;
  if (intro !== null) pages[intro] = { ...pages[intro], elements: o.intro!(intro) };
  const left = new Set(photos);
  const groups: (Omit<Group, "title"> & { title?: string; list: Asset[] })[] = given
    ? given.map((g) => ({ ...g, list: g.photos.filter((p) => left.has(p)) })).filter((g) => g.list.length)
    : (o.chapters === false ? [photos] : detectChapters(photos, Math.floor(slots.length / PAGES_PER_CHAPTER))).map((list) => ({ id: list[0]?.id ?? "", photos: list, list }));
  const variety = o.variety ?? "calm";
  if (groups.length < (given ? 1 : 2)) return { pages, omitted: fillRhythm({ ...o, variety }, pages, slots, photos).omitted + duplicates, chapters: [], intro, tight };

  const share = sharePages(groups.map((g) => Math.max(0, g.list.length - 2)), slots.length - groups.length);
  const chapters: Chapter[] = [];
  let omitted = duplicates, at = 0, beat = 0;
  groups.forEach(({ id, title: name, photos: all, list: group, icon }, i) => {
    const page = slots[at++];
    const head = headline(all), own = o.texts?.[id];
    // Neben einem vorgegebenen Namen steht immer der Zeitraum.
    if (name) head.overline = dateRange(all);
    const title = own?.title?.trim() || name || head.title;
    const top = heroes(group, pagePrint(o.print, page));
    design(page, top.length < 2 ? "side-story" : "chapter", top, { overline: head.overline, title, body: own?.body }, icon);
    const content = slots.slice(at, (at += share[i]));
    const filled = fillRhythm({ ...o, pages, variety }, pages, content, group.filter((p) => !top.includes(p)), beat);
    omitted += filled.omitted;
    beat = filled.beat;
    chapters.push({ id, page, assets: group, ...head, title });
  });
  for (const i of slots.slice(at)) pages[i] = { ...pages[i], elements: [] };
  return { pages, omitted, chapters, intro, tight };
}
