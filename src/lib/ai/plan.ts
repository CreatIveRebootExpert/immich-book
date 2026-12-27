import { BACKGROUNDS } from "../book/presets";
import { pageSide, safeRect } from "../book/geometry";
import type { Asset, Background, Book, Page, TextElement } from "../book/types";
import { DEFAULT_FONT } from "../fonts/catalog";
import { applyTemplate, autoLayout, rankTemplates } from "../layout/solver";
import { MAX_PHOTOS, templateById, TEMPLATES } from "../layout/templates";
import { layoutText, type GetMetrics } from "../render/text";
import type { Plan, Texts } from "./schema";

export type Privacy = { names: boolean; images: boolean };
export type Part = { photos: Asset[]; slots: number[] };

const time = (a: Asset) => Date.parse(a.takenAt) || 0;

/** Ersetzt bekannte Personennamen, auch Vornamen, damit sie nicht über Beschreibung oder Titel hinausgehen. */
export function hideNames(text: string, people: string[]): string {
  const words = [...new Set(people.flatMap((n) => [n, ...n.split(/\s+/)]).filter((w) => w.length > 1))].sort((a, b) => b.length - a.length);
  if (!words.length) return text;
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?:s|’s|'s)?(?![\\p{L}\\p{N}])`, "giu"), "[Person]");
}

/** Genau diese Angaben verlassen den Server. Dateinamen, Kamera und Immich-IDs gehören bewusst nicht dazu. */
export function describePhoto(a: Asset, alias: string, privacy: Privacy, people: string[]) {
  const clean = (t: string) => (privacy.names ? t : hideNames(t, people));
  const r = a.width / a.height;
  const out: Record<string, unknown> = { id: alias, zeit: a.takenAt.slice(0, 16).replace("T", " "), format: `${r > 1.05 ? "quer" : r < 0.95 ? "hoch" : "quadratisch"} ${r.toFixed(2)}` };
  if (a.place) out.ort = a.place;
  if (a.faces?.length) out.gesichter = a.faces.length;
  if (privacy.names && a.people.length) out.personen = a.people;
  if (a.favorite) out.favorit = true;
  if (a.rating) out.bewertung = a.rating;
  if (a.description) out.beschreibung = clean(a.description).slice(0, 300);
  if (a.tags.length) out.schlagworte = a.tags.map(clean).slice(0, 10);
  if (a.duplicateId) out.serie = a.duplicateId;
  return out;
}
/** Seriengruppen als kurze Nummern statt Immich-IDs */
export function describeAll(photos: Asset[], privacy: Privacy, people: string[]) {
  const groups = new Map<string, number>();
  return photos.map((p, i) => {
    const d = describePhoto(p, `f${i + 1}`, privacy, people);
    if (p.duplicateId) { if (!groups.has(p.duplicateId)) groups.set(p.duplicateId, groups.size + 1); d.serie = groups.get(p.duplicateId); }
    return d;
  });
}

/** Teilt große Alben an den größten Zeitlücken in Abschnitte und verteilt die Seiten im Verhältnis der Fotos. */
export function split(photos: Asset[], slots: number[], size: number): Part[] {
  const sorted = [...photos].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  const k = Math.max(1, Math.min(Math.ceil(sorted.length / size), slots.length));
  if (k === 1) return [{ photos: sorted, slots }];
  const cuts = [0];
  const step = sorted.length / k;
  for (let i = 1; i < k; i++) {
    const lo = Math.max(cuts[i - 1] + 1, Math.round((i - 0.25) * step)), hi = Math.min(sorted.length - (k - i), Math.round((i + 0.25) * step));
    let best = lo;
    for (let j = lo; j <= hi; j++) if (time(sorted[j]) - time(sorted[j - 1]) > time(sorted[best]) - time(sorted[best - 1])) best = j;
    cuts.push(best);
  }
  cuts.push(sorted.length);
  const parts: Part[] = [];
  let used = 0;
  for (let i = 0; i < k; i++) {
    const end = i === k - 1 ? slots.length : Math.min(slots.length - (k - 1 - i), Math.max(used + 1, Math.round((cuts[i + 1] / sorted.length) * slots.length)));
    parts.push({ photos: sorted.slice(cuts[i], cuts[i + 1]), slots: slots.slice(used, end) });
    used = end;
  }
  return parts;
}

const luminance = (hex: string) => [1, 3, 5].reduce((s, at, i) => s + (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][i], 0);
/** Schwarz oder Weiß, je nachdem, was sich vom Hintergrund besser abhebt */
export function readable(bg: Background): string {
  const list = bg.type === "color" ? [bg.color] : bg.type === "gradient" ? [bg.from, bg.to] : bg.type === "pattern" ? [bg.bg] : [bg.tint];
  return list.reduce((s, c) => s + luminance(c), 0) / list.length > 0.2 ? "#000000" : "#ffffff";
}
export function mainFont(book: Book): string {
  const count = new Map<string, number>();
  for (const p of book.pages) for (const e of p.elements) if (e.type === "text") count.set(e.font, (count.get(e.font) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? DEFAULT_FONT;
}

export type Built = { pages: Map<number, Page>; unused: Asset[]; lostTexts: number };
/**
 * Macht aus dem Vorschlag echte Seiten. Unbekannte und doppelte Fotos entfallen, unpassende Vorlagen werden ersetzt,
 * alle Maße kommen vom eigenen Solver. So kann keine Antwort Abstände verletzen oder Bilder erfinden.
 */
export function buildPages(plan: Plan, part: Part, book: Book, makeId: () => string): Built {
  const byAlias = new Map(part.photos.map((p, i) => [`f${i + 1}`, p]));
  const used = new Set<string>();
  const pages = new Map<number, Page>();
  const font = mainFont(book);
  let lostTexts = 0;
  const free = [...part.slots];
  for (const want of plan.pages) {
    if (!free.length) break;
    const photos: Asset[] = [];
    for (const alias of want.photos) {
      const a = byAlias.get(alias.trim());
      if (a && !used.has(a.id) && photos.length < MAX_PHOTOS) { photos.push(a); used.add(a.id); }
    }
    const title = want.title.trim().slice(0, 200), caption = want.caption.trim().slice(0, 600);
    if (!photos.length && !title) continue;
    const index = free.shift()!;
    const side = pageSide(index);
    const content = { title: title || undefined, caption: caption || undefined };
    const chosen = templateById(want.template);
    const holds = (t: { texts: string[] }) => (!title || t.texts.includes("title")) && (!caption || t.texts.includes("caption"));
    const template = chosen && chosen.photos === photos.length && holds(chosen) ? chosen : (rankTemplates(photos, book.print, side, content)[0] ?? templateById("title-only")!);
    if (title && !template.texts.includes("title")) lostTexts++;
    if (caption && !template.texts.includes("caption")) lostTexts++;
    const background = BACKGROUNDS.find((b) => b.id === want.background)?.value ?? book.pages[index].background;
    pages.set(index, { ...book.pages[index], background, elements: applyTemplate({ template, photos, print: book.print, side, makeId, ...content, font, textColor: readable(background) }).elements });
  }
  return { pages, unused: part.photos.filter((p) => !used.has(p.id)), lostTexts };
}

/** Seiten, die Claude offengelassen hat, füllt die regelbasierte Anordnung mit den übrigen Fotos. */
export function fillGaps(book: Book, built: Map<number, Page>, slots: number[], unused: Asset[], title: string, makeId: () => string): { pages: Map<number, Page>; filled: number } {
  const gaps = slots.filter((i) => !built.has(i));
  if (!gaps.length) return { pages: built, filled: 0 };
  const canvas = book.pages.map((p, i) => ({ ...(built.get(i) ?? p), locked: !gaps.includes(i) }));
  const r = autoLayout({ pages: canvas, photos: unused, print: book.print, title, makeId });
  const pages = new Map(built);
  for (const i of gaps) pages.set(i, { ...r.pages[i], locked: book.pages[i].locked });
  return { pages, filled: gaps.length };
}

export type TextField = { id: string; page: number; el: TextElement };
export const textFields = (book: Book): TextField[] =>
  book.pages.flatMap((p, page) => (p.locked ? [] : p.elements.filter((e) => e.type === "text").map((el) => ({ page, el })))).map((x, i) => ({ id: `t${i + 1}`, ...x }));

/** Wie viele Zeichen bei gleichbleibender Schriftgröße etwa hineinpassen */
export const capacity = (el: TextElement) => {
  const em = el.sizePt * 0.3528;
  return Math.max(4, Math.floor((el.w / (em * (0.5 + el.letterSpacing))) * Math.max(1, Math.floor(el.h / (em * el.lineHeight))) * 0.8));
};

/** Ändert ausschließlich den Wortlaut. Was nicht in den Rahmen passt, bleibt beim alten Text. */
export function applyTexts(answer: Texts, book: Book, metrics: GetMetrics): { pages: Map<number, Page>; changed: number; tooLong: number } {
  const fields = new Map(textFields(book).map((f) => [f.id, f]));
  const pages = new Map<number, Page>();
  let changed = 0, tooLong = 0;
  for (const { id, text } of answer.texts) {
    const f = fields.get(id.trim());
    fields.delete(id.trim());
    const value = text.trim().slice(0, 5000);
    if (!f || !value || value === f.el.text) continue;
    const face = metrics(f.el.font, f.el.bold, f.el.italic);
    if (face && layoutText({ ...f.el, text: value }, face).overflow) { tooLong++; continue; }
    const page = pages.get(f.page) ?? book.pages[f.page];
    pages.set(f.page, { ...page, elements: page.elements.map((e) => (e.id === f.el.id && e.type === "text" ? { ...e, text: value } : e)) });
    changed++;
  }
  return { pages, changed, tooLong };
}

export const templateList = () => TEMPLATES.map((t) => ({ id: t.id, name: t.name, fotos: t.photos, ...(t.texts.length ? { texte: t.texts } : {}), ...(t.area === "bleed" ? { randlos: true } : {}) }));
export const backgroundList = () => BACKGROUNDS.map((b) => ({ id: b.id, name: b.name }));
export const pageShape = (book: Book) => { const s = safeRect(book.print, "right"); return `${book.print.width} × ${book.print.height} mm, nutzbar ${Math.round(s.w)} × ${Math.round(s.h)} mm`; };
