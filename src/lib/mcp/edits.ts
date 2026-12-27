import { z } from "zod";
import { emptyPage, BACKGROUNDS } from "../book/presets";
import { pageSide, rescalePage } from "../book/geometry";
import { backgroundSchema, bookSchema, color, cropSchema, elementSchema, NO_EFFECTS, pageSchema, printSchema } from "../book/schema";
import type { Asset, Background, Book, Element, PhotoElement, TextElement } from "../book/types";
import { DEFAULT_FONT } from "../fonts/catalog";
import { mainFont, readable } from "../ai/plan";
import { applyTemplate, autoLayout, rankTemplates, smartCrop } from "../layout/solver";
import { MAX_PHOTOS, templateById } from "../layout/templates";

/** Fehler, dessen Meldung der Agent lesen und beheben kann */
export class EditError extends Error {}
const fail = (message: string): never => { throw new EditError(message); };

/** Seiten zählen für Agenten wie in der Oberfläche ab 1. */
export const pageNumber = z.number().int().min(1).max(300);
function pageAt(book: Book, number: number) {
  const page = book.pages[number - 1];
  if (!page) return fail(`Seite ${number} gibt es nicht, das Buch hat ${book.pages.length} Seiten.`);
  return page.locked ? fail(`Seite ${number} ist gesperrt. Entsperren kann sie nur der Mensch im Editor.`) : page;
}
const backgroundById = (id: string): Background => BACKGROUNDS.find((b) => b.id === id)?.value ?? fail(`Den Hintergrund „${id}“ gibt es nicht. list_design_options nennt alle.`);

/**
 * Letzte Prüfung vor dem Speichern, gleich welches Werkzeug geändert hat: Gesperrte Seiten sind unverändert
 * und an ihrem Platz, alle Fotos sind bekannt, das Buch entspricht dem Schema.
 */
export function finish(before: Book, after: Book): Book {
  const used = new Map<string, Asset>();
  for (const p of after.pages)
    for (const id of [p.background.type === "photo" ? p.background.assetId : null, ...p.elements.map((e) => (e.type === "photo" ? e.assetId : null))])
      if (id && after.assets[id]) used.set(id, after.assets[id]);
  const book = bookSchema.parse({ ...after, assets: Object.fromEntries(used) });
  before.pages.forEach((p, i) => {
    // Durch das Schema, damit die Reihenfolge der Felder nicht zählt
    if (p.locked && JSON.stringify(pageSchema.parse(p)) !== JSON.stringify(book.pages[i])) fail(`Seite ${i + 1} ist gesperrt und würde sich ändern oder verschieben. Entsperren kann sie nur der Mensch im Editor.`);
  });
  return book;
}

export const fillInput = z.object({
  page: pageNumber,
  photos: z.array(z.string()).max(MAX_PHOTOS).describe("Foto-Kennungen aus list_photos in Lesereihenfolge. Leer nur für reine Titelseiten oder zum Leeren der Seite."),
  template: z.string().optional().describe("Kennung einer Vorlage mit genau so vielen Fotos. Ohne Angabe wählt die App die am besten passende."),
  title: z.string().trim().max(200).optional(), caption: z.string().trim().max(600).optional(),
  background: z.string().optional().describe("Kennung eines Hintergrunds. Ohne Angabe bleibt der bisherige."),
  font: z.string().max(80).optional(),
}).strict();

export function fillPages(book: Book, list: z.infer<typeof fillInput>[], asset: (key: string) => Asset, makeId: () => string, allowRepeat: boolean): Book {
  const pages = [...book.pages];
  const targets = new Set(list.map((x) => x.page));
  if (targets.size !== list.length) fail("Eine Seite kommt mehrfach vor.");
  const placed = new Map<string, number>();
  book.pages.forEach((p, i) => { if (!targets.has(i + 1)) for (const e of p.elements) if (e.type === "photo" && e.assetId) placed.set(e.assetId, i + 1); });
  for (const want of list) {
    const page = pageAt(book, want.page);
    const photos = want.photos.map(asset);
    for (const [i, p] of photos.entries()) {
      const at = placed.get(p.id);
      if (at !== undefined && !allowRepeat) fail(`Foto ${want.photos[i]} liegt schon auf Seite ${at}. Mit allow_repeat ist das erlaubt.`);
      placed.set(p.id, want.page);
    }
    const content = { title: want.title || undefined, caption: want.caption || undefined };
    const background = want.background ? backgroundById(want.background) : page.background;
    let elements: Element[] = [];
    if (photos.length || content.title || content.caption) {
      const side = pageSide(want.page - 1);
      const template = want.template ? (templateById(want.template) ?? fail(`Die Vorlage „${want.template}“ gibt es nicht. list_design_options nennt alle.`)) : rankTemplates(photos, book.print, side, content)[0];
      if (!template) return fail(`Seite ${want.page}: Dafür gibt es keine Vorlage. Bildtexte brauchen mindestens ein Foto.`);
      if (template.photos !== photos.length) fail(`Seite ${want.page}: Die Vorlage „${template.id}“ braucht ${template.photos} Fotos, angegeben sind ${photos.length}.`);
      for (const role of ["title", "caption"] as const)
        if (content[role] && !template.texts.includes(role)) fail(`Seite ${want.page}: ${want.template ? `Die Vorlage „${template.id}“ hat` : `Für ${photos.length} Fotos mit diesen Texten gibt es`} keinen Platz für ${role}. Wähle eine passende Vorlage oder setze den Text mit edit_elements.`);
      elements = applyTemplate({ template, photos, print: book.print, side, makeId, ...content, font: want.font ?? mainFont(book), textColor: readable(background) }).elements;
    }
    pages[want.page - 1] = { ...page, background, elements };
  }
  return { ...book, pages };
}

/** Regelbasierte Anordnung; bei einem Seitenbereich bleiben die übrigen Seiten und ihre Fotos unberührt. */
export function arrange(book: Book, photos: Asset[], title: string, makeId: () => string, range?: { from: number; to: number }): { book: Book; omitted: number } {
  if (range && (range.from > range.to || range.to > book.pages.length)) fail(`Der Bereich ${range.from} bis ${range.to} passt nicht zu ${book.pages.length} Seiten.`);
  const inside = (i: number) => !range || (i >= range.from - 1 && i <= range.to - 1);
  if (!book.pages.some((p, i) => inside(i) && !p.locked)) fail("Alle diese Seiten sind gesperrt.");
  const r = autoLayout({ pages: book.pages.map((p, i) => (inside(i) ? p : { ...p, locked: true })), photos, print: book.print, title, makeId });
  return { book: { ...book, pages: r.pages.map((p, i) => ({ ...p, locked: book.pages[i].locked })) }, omitted: r.omitted };
}

const unit = z.number().min(0).max(1);
const signed = z.number().min(-1).max(1);
// Bewusst ohne Vorgabewerte: Was fehlt, bleibt beim Ändern unverändert.
const shared = { x: z.number(), y: z.number(), w: z.number(), h: z.number(), rotation: z.number().min(-360).max(360), opacity: unit };
const photoOnly = {
  photo: z.string().nullable().describe("Foto-Kennung, null für einen leeren Rahmen"),
  crop: cropSchema.describe("cx/cy: Mitte des Ausschnitts als Anteil des Bildes, zoom ab 1. Ohne Angabe richtet die App ihn an Gesichtern aus."),
  effects: z.object({ blur: unit, sharpen: unit, outline: unit, outlineOnly: z.boolean(), grayscale: unit, sepia: unit, brightness: signed, contrast: signed, saturation: signed }).partial().strict(),
  radius: z.number().min(0).max(500), border: z.object({ width: z.number().min(0).max(50), color }),
};
const textOnly = {
  text: z.string().max(5000), font: z.string().max(80), bold: z.boolean(), italic: z.boolean(), sizePt: z.number().min(4).max(400), color,
  align: z.enum(["left", "center", "right"]), valign: z.enum(["top", "middle", "bottom"]), lineHeight: z.number().min(0.7).max(4), letterSpacing: z.number().min(-0.2).max(2),
};
const fields = z.object({ ...shared, ...photoOnly, ...textOnly, layer: z.enum(["front", "back"]).describe("ganz nach vorn oder hinten") }).partial().strict();
type Fields = z.infer<typeof fields>;
export const editInput = {
  change: z.array(z.object({ page: pageNumber, id: z.string(), set: fields }).strict()).max(200).default([]).describe("Nur die genannten Eigenschaften ändern sich. Maße in mm ab der linken oberen Ecke der Seite."),
  add: z.array(z.object({ page: pageNumber, type: z.enum(["photo", "text"]), ...shared, rotation: shared.rotation.optional(), opacity: shared.opacity.optional(), ...fields.pick({ ...mapTrue(photoOnly), ...mapTrue(textOnly) }).shape }).strict()).max(100).default([]),
  remove: z.array(z.object({ page: pageNumber, id: z.string() }).strict()).max(200).default([]),
};
function mapTrue<T extends object>(o: T) { return Object.fromEntries(Object.keys(o).map((k) => [k, true])) as { [K in keyof T]: true }; }

function wrongFields(set: object, type: Element["type"]) {
  const alien = Object.keys(set).filter((k) => k in (type === "photo" ? textOnly : photoOnly));
  if (alien.length) fail(`${alien.join(", ")} gibt es nur bei ${type === "photo" ? "Texten" : "Fotos"}.`);
}

function patch(el: Element, set: Fields, asset: (key: string) => Asset, assets: Record<string, Asset>): Element {
  const { layer, photo, crop, effects, ...rest } = set;
  void layer;
  if (el.type === "text") return { ...el, ...rest } as TextElement;
  const next = { ...el, ...rest, effects: { ...el.effects, ...effects } } as PhotoElement;
  if (photo !== undefined) next.assetId = photo === null ? null : asset(photo).id;
  const a = next.assetId ? (photo ? asset(photo) : assets[next.assetId]) : undefined;
  // Neues Foto oder neues Seitenverhältnis: Der alte Ausschnitt passt nicht mehr.
  if (crop) next.crop = crop;
  else if (a && (photo !== undefined || Math.abs(next.w / next.h - el.w / el.h) > 0.001)) next.crop = smartCrop(a, next);
  return next;
}

export function editElements(book: Book, o: z.infer<z.ZodObject<typeof editInput>>, asset: (key: string) => Asset, makeId: () => string): Book {
  const pages = [...book.pages];
  const locate = (number: number, id: string) => {
    pageAt(book, number);
    const elements = pages[number - 1].elements;
    const at = elements.findIndex((e) => e.id === id);
    return at < 0 ? fail(`Auf Seite ${number} gibt es kein Element ${id}. read_page nennt die Kennungen.`) : { elements: [...elements], at };
  };
  const put = (number: number, elements: Element[]) => { pages[number - 1] = { ...pages[number - 1], elements }; };
  for (const { page, id, set } of o.change) {
    const { elements, at } = locate(page, id);
    wrongFields(set, elements[at].type);
    const [el] = elements.splice(at, 1);
    elements.splice(set.layer === "front" ? elements.length : set.layer === "back" ? 0 : at, 0, patch(el, set, asset, book.assets));
    put(page, elements);
  }
  for (const { page, id } of o.remove) {
    const { elements, at } = locate(page, id);
    elements.splice(at, 1);
    put(page, elements);
  }
  for (const { page, type, ...set } of o.add) {
    wrongFields(set, type);
    const target = pageAt(book, page);
    const base = { id: makeId(), x: set.x, y: set.y, w: set.w, h: set.h, rotation: 0, opacity: 1 };
    const blank: Element = type === "photo"
      ? { ...base, type, assetId: null, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: { ...NO_EFFECTS }, radius: 0, border: { width: 0, color: "#ffffff" } }
      : { ...base, type, text: "", font: book.pages.some((p) => p.elements.some((e) => e.type === "text")) ? mainFont(book) : DEFAULT_FONT, bold: false, italic: false, sizePt: 14, color: readable(target.background), align: "left", valign: "top", lineHeight: 1.3, letterSpacing: 0 };
    put(page, [...pages[page - 1].elements, elementSchema.parse(patch(blank, set, asset, book.assets))]);
  }
  return { ...book, pages };
}

export const backgroundInput = z.union([
  z.string().describe("Kennung aus list_design_options"),
  ...backgroundSchema.options.slice(0, 3) as [typeof backgroundSchema.options[0], typeof backgroundSchema.options[1], typeof backgroundSchema.options[2]],
  z.object({ type: z.literal("photo"), photo: z.string(), blur: unit.default(0.5), tint: color.default("#ffffff"), tintOpacity: unit.default(0.35) }),
]);
export function setBackground(book: Book, numbers: number[] | "all", value: z.infer<typeof backgroundInput>, asset: (key: string) => Asset): Book {
  let bg: Background;
  if (typeof value === "string") bg = backgroundById(value);
  else if (value.type === "photo") { const { photo, ...rest } = value; bg = { ...rest, assetId: asset(photo).id }; }
  else bg = value;
  if (numbers !== "all") for (const n of numbers) pageAt(book, n);
  return { ...book, pages: book.pages.map((p, i) => ((numbers === "all" ? !p.locked : numbers.includes(i + 1)) ? { ...p, background: bg } : p)) };
}

export const pagesInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), count: z.number().int().min(1).max(100), after: z.number().int().min(0).max(300).optional().describe("Seite, hinter der eingefügt wird; ohne Angabe am Ende") }),
  z.object({ action: z.literal("remove"), pages: z.array(pageNumber).min(1).max(300) }),
  z.object({ action: z.literal("move"), page: pageNumber, to: pageNumber }),
]);
export function changePages(book: Book, o: z.infer<typeof pagesInput>, makeId: () => string): Book {
  let pages = [...book.pages];
  if (o.action === "add") {
    const at = o.after ?? pages.length;
    if (at > pages.length) fail(`Seite ${at} gibt es nicht.`);
    pages.splice(at, 0, ...Array.from({ length: o.count }, () => emptyPage(makeId())));
  } else if (o.action === "remove") {
    for (const n of o.pages) pageAt(book, n);
    pages = pages.filter((_, i) => !o.pages.includes(i + 1));
  } else {
    pageAt(book, o.page);
    if (o.to > pages.length) fail(`Seite ${o.to} gibt es nicht.`);
    pages.splice(o.to - 1, 0, ...pages.splice(o.page - 1, 1));
  }
  const m = book.print.pageMultiple;
  if (pages.length < 2 || pages.length > 300 || pages.length % m) fail(`Das ergäbe ${pages.length} Seiten. Erlaubt sind 2 bis 300 in Schritten von ${m}.`);
  return { ...book, pages };
}

export const printInput = z.object(printSchema.shape).partial().strict();
export function setPrint(book: Book, settings: z.infer<typeof printInput>, makeId: () => string): Book {
  const print = printSchema.parse({ ...book.print, ...settings });
  const pages = book.pages.map((p) => rescalePage(p, book.print, print));
  while (pages.length % print.pageMultiple) pages.push(emptyPage(makeId()));
  return { ...book, print, pages };
}
