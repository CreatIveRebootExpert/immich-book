import { pageLabel, reformat } from "../book/cover";
import { z } from "zod";
import { emptyPage, BACKGROUNDS } from "../book/presets";
import { pageSide, pictureRect, coverPages, pagePrint } from "../book/geometry";
import { ACROSS, backgroundSchema, bookSchema, captionSchema, color, cropSchema, elementSchema, frameSchema, NO_EFFECTS, pageSchema, PHOTO_DEFAULTS, POLAROID, polaroidSchema, printSchema, SHAPES, styleSchema, TEXT_DEFAULTS, TEXT_ROLES, coverSchema, type Frame } from "../book/schema";
import type { Asset, Background, Book, BookStyle, Element, PhotoElement, PrintSettings, ShapeElement } from "../book/types";
import { captionStyle, restyle, roleProps, styleTexts } from "../design/apply";
import { FRAMES, makeFrame, styleFrame } from "../design/frames";
import { designById, designPages, placeDesign } from "../design/layouts";
import { ORNAMENTS } from "../design/ornaments";
import { sizedStyle, styleById, STYLES } from "../design/styles";
import { svgToArt } from "../design/svg";
import type { GetMetrics } from "../render/text";
import { mainFont, readable, templateFont } from "../ai/plan";
import { arrangeBook, type Chapter, type Variety } from "../layout/chapters";
import { applyTemplate, rankTemplates, smartCrop } from "../layout/solver";
import { MAX_PHOTOS, templateById } from "../layout/templates";

/** Fehler, dessen Meldung der Agent lesen und beheben kann */
export class EditError extends Error {}
const fail = (message: string): never => { throw new EditError(message); };

/** Seiten zählen für Agenten wie in Editor und Vorschau: ab 1, der Umschlag zählt nicht mit und hat eigene Namen. */
const COVER = ["titel", "rueckseite"] as const;
const insideNumber = z.number().int().min(1).max(300);
export const pageNumber = z.union([insideNumber, z.enum(COVER)]).describe("Seitenzahl wie im Editor; „titel“ und „rueckseite“ nur bei Büchern mit eigenem Umschlag");
export type PageNumber = z.infer<typeof pageNumber>;
/** Angabe für den Agenten zu einem Index in `book.pages`; Gegenstück zu `pageIndex` */
export const pageRef = (print: PrintSettings, index: number): PageNumber => (index < coverPages(print) ? COVER[index] : index + 1 - coverPages(print));
export const pageCount = (book: Book) => ({ seiten: book.pages.length - coverPages(book.print), ...(book.print.cover ? { umschlag: [...COVER] } : {}) });
export function pageIndex(book: Book, page: PageNumber): number {
  const c = coverPages(book.print);
  if (typeof page === "string") return c ? COVER.indexOf(page) : fail(`Dieses Buch hat keinen eigenen Umschlag, „${page}“ gibt es nur mit Umschlag. Seite 1 ist hier der Titel.`);
  const index = page - 1 + c;
  return book.pages[index] ? index : fail(`Seite ${page} gibt es nicht, das Buch hat ${book.pages.length - c} ${c ? "Innenseiten" : "Seiten"}.`);
}
function pageAt(book: Book, index: number) {
  const page = book.pages[index];
  return page.locked ? fail(`${pageLabel(book.print, index)} ist gesperrt. Entsperren kann sie nur der Mensch im Editor.`) : page;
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
    if (p.locked && JSON.stringify(pageSchema.parse(p)) !== JSON.stringify(book.pages[i])) fail(`${pageLabel(before.print, i)} ist gesperrt und würde sich ändern oder verschieben. Entsperren kann sie nur der Mensch im Editor.`);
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
  const targets = new Set(list.map((x) => pageIndex(book, x.page)));
  if (targets.size !== list.length) fail("Eine Seite kommt mehrfach vor.");
  const placed = new Map<string, number>();
  book.pages.forEach((p, i) => { if (!targets.has(i)) for (const e of p.elements) if (e.type === "photo" && e.assetId) placed.set(e.assetId, i); });
  for (const want of list) {
    const index = pageIndex(book, want.page), label = pageLabel(book.print, index);
    const page = pageAt(book, index);
    const photos = want.photos.map(asset);
    for (const [i, p] of photos.entries()) {
      const at = placed.get(p.id);
      if (at !== undefined && !allowRepeat) fail(`Foto ${want.photos[i]} liegt schon auf ${at < coverPages(book.print) ? "der " : ""}${pageLabel(book.print, at)}. Mit allow_repeat ist das erlaubt.`);
      placed.set(p.id, index);
    }
    const content = { title: want.title || undefined, caption: want.caption || undefined };
    const background = want.background ? backgroundById(want.background) : page.background;
    let elements: Element[] = [];
    if (photos.length || content.title || content.caption) {
      const side = pageSide(index);
      const template = want.template ? (templateById(want.template) ?? fail(`Die Vorlage „${want.template}“ gibt es nicht. list_design_options nennt alle.`)) : rankTemplates(photos, pagePrint(book.print, index), side, content)[0];
      if (!template) return fail(`${label}: Dafür gibt es keine Vorlage. Bildtexte brauchen mindestens ein Foto.`);
      if (template.photos !== photos.length) fail(`${label}: Die Vorlage „${template.id}“ braucht ${template.photos} Fotos, angegeben sind ${photos.length}.`);
      for (const role of ["title", "caption"] as const)
        if (content[role] && !template.texts.includes(role)) fail(`${label}: ${want.template ? `Die Vorlage „${template.id}“ hat` : `Für ${photos.length} Fotos mit diesen Texten gibt es`} keinen Platz für ${role}. Wähle eine passende Vorlage oder setze den Text mit edit_elements.`);
      elements = styleTexts(applyTemplate({ template, photos, print: pagePrint(book.print, index), side, makeId, ...content }).elements, book.style, background, want.font ?? templateFont(book));
    }
    pages[index] = { ...page, background, elements };
  }
  return { ...book, pages };
}

/** Regelbasierte Anordnung; bei einem Seitenbereich bleiben die übrigen Seiten und ihre Fotos unberührt. */
export function arrange(book: Book, photos: Asset[], title: string, makeId: () => string, range?: { from?: PageNumber; to?: PageNumber }, options: { chapters?: boolean; variety?: Variety; metrics?: GetMetrics } = {}): { book: Book; omitted: number; chapters: Chapter[] } {
  // Der Umschlag gehört nur zum Bereich, wenn er ausdrücklich genannt ist.
  const from = range ? pageIndex(book, range.from ?? 1) : 0, to = range?.to ? pageIndex(book, range.to) : book.pages.length - 1;
  if (from > to) fail(`Der Bereich ist leer: ${pageLabel(book.print, from)} liegt hinter ${pageLabel(book.print, to)}.`);
  const inside = (i: number) => i >= from && i <= to;
  if (!book.pages.some((p, i) => inside(i) && !p.locked)) fail("Alle diese Seiten sind gesperrt.");
  const r = arrangeBook({ pages: book.pages.map((p, i) => (inside(i) ? p : { ...p, locked: true })), photos, print: book.print, style: book.style, title, makeId, ...options });
  return { book: { ...book, pages: r.pages.map((p, i) => ({ ...p, locked: book.pages[i].locked })) }, omitted: r.omitted, chapters: r.chapters };
}

const unit = z.number().min(0).max(1);
const signed = z.number().min(-1).max(1);
// Bewusst ohne Vorgabewerte: Was fehlt, bleibt beim Ändern unverändert.
const shared = { x: z.number(), y: z.number(), w: z.number(), h: z.number(), rotation: z.number().min(-360).max(360), opacity: unit, across: z.enum(ACROSS).describe("Läuft das Element über den Falz auf der Gegenseite weiter? below: dort hinter deren Inhalt, above: davor, no: am Falz abgeschnitten") };
const framePart = frameSchema.partial().strict().nullable().describe("Schmuckrahmen innerhalb des Elements, bei Fotos statt polaroid, bei Formen nur für rect (die Öffnung bleibt frei). kind nennt die Art aus list_design_options; Breite in mm und Farben kommen ohne Angabe passend zum Buchstil. null ohne");
const photoOnly = {
  photo: z.string().nullable().describe("Foto-Kennung, null für einen leeren Rahmen"),
  crop: cropSchema.describe("cx/cy: Mitte des Ausschnitts als Anteil des Bildes, zoom ab 1. Ohne Angabe richtet die App ihn an Gesichtern aus."),
  effects: z.object({ blur: unit, sharpen: unit, outline: unit, outlineOnly: z.boolean(), grayscale: unit, sepia: unit, brightness: signed, contrast: signed, saturation: signed }).partial().strict(),
  radius: z.number().min(0).max(500), border: z.object({ width: z.number().min(0).max(50), color }),
  polaroid: polaroidSchema.partial().strict().nullable().describe("Sofortbild: Papierrand an drei Seiten (side) und breiter Streifen unten (bottom), beides in mm innerhalb des Rahmens. {} für übliche Maße, null ohne"),
  frame: framePart,
  caption: captionSchema.partial().strict().nullable().describe("Bildunterschrift auf dem Papierstreifen eines Sofortbilds; Schrift und Farbe kommen ohne Angabe aus dem Buchstil"),
  shadow: unit.describe("Schattenwurf, dezent ist 0.4"),
};
const textOnly = {
  text: z.string().max(5000), font: z.string().max(80), bold: z.boolean(), italic: z.boolean(), sizePt: z.number().min(4).max(400), color,
  align: z.enum(["left", "center", "right"]), valign: z.enum(["top", "middle", "bottom"]), lineHeight: z.number().min(0.7).max(4), letterSpacing: z.number().min(-0.2).max(2),
  role: z.enum(TEXT_ROLES).nullable().describe("Rolle im Buchstil; setzt Schrift, Größe, Farbe und Abstände, die übrigen Angaben gehen vor"), hyphenate: z.boolean().describe("deutsche Silbentrennung"), paragraphSpacing: z.number().min(0).max(5).describe("Absatzabstand in Zeilenhöhen"),
};
const shapeOnly = {
  shape: z.enum(SHAPES).describe("line läuft waagerecht durch die Mitte des Rahmens; Rahmenhöhe 2 mm genügt"), fill: color.nullable(), stroke: color, strokeWidth: z.number().min(0).max(50).describe("mm"), dashed: z.boolean(), radius: z.number().min(0).max(500), frame: framePart,
};
const ornamentOnly = {
  ornament: z.string().max(40).describe("Kennung aus list_design_options"), svg: z.string().max(60_000).describe("eigene Grafik als SVG-Quelltext statt eines Ornaments aus dem Katalog; übernommen werden nur die Umrisse in einer Farbe"), color, flip: z.boolean().describe("gespiegelt"),
};
const ONLY = { photo: photoOnly, text: textOnly, shape: shapeOnly, ornament: ornamentOnly };
const NAMES = { photo: "Foto", text: "Text", shape: "Form", ornament: "Ornament" };
const own = { ...photoOnly, ...textOnly, ...shapeOnly, ...ornamentOnly };
const fields = z.object({ ...shared, ...own, layer: z.enum(["front", "back"]).describe("ganz nach vorn oder hinten") }).partial().strict();
type Fields = z.infer<typeof fields>;
export const editInput = {
  change: z.array(z.object({ page: pageNumber, id: z.string(), set: fields }).strict()).max(200).default([]).describe("Nur die genannten Eigenschaften ändern sich. Maße in mm ab der linken oberen Ecke der Seite."),
  add: z.array(z.object({ page: pageNumber, type: z.enum(["photo", "text", "shape", "ornament"]), ...shared, rotation: shared.rotation.optional(), opacity: shared.opacity.optional(), across: shared.across.optional(), ...fields.pick(mapTrue(own)).shape }).strict()).max(100).default([]),
  remove: z.array(z.object({ page: pageNumber, id: z.string() }).strict()).max(200).default([]),
};
function mapTrue<T extends object>(o: T) { return Object.fromEntries(Object.keys(o).map((k) => [k, true])) as { [K in keyof T]: true }; }

function wrongFields(set: object, type: Element["type"]) {
  const alien = Object.keys(set).filter((k) => k in own && !(k in ONLY[type]));
  if (alien.length) fail(`${alien.join(", ")} gibt es beim Typ „${NAMES[type]}“ nicht.`);
}

function frameFor(el: PhotoElement | ShapeElement, want: Partial<Frame> | null, book: Book): Frame | null {
  if (!want) return null;
  const kind = want.kind ?? el.frame?.kind ?? styleFrame(book.style);
  return { ...(el.frame?.kind === kind ? el.frame : makeFrame(book.style, kind, el)), ...want, kind };
}

function patch(el: Element, set: Fields, asset: (key: string) => Asset, book: Book): Element {
  const { layer, photo, crop, effects, polaroid, frame, caption, role, svg, ...rest } = set;
  void layer;
  if (el.type === "text") return { ...el, ...(role ? roleProps(book.style, role) : {}), ...(role === undefined ? {} : { role }), ...rest } as Element;
  if (el.type === "ornament") {
    if (rest.ornament && !ORNAMENTS[rest.ornament]) fail(`Das Ornament „${rest.ornament}“ gibt es nicht. list_design_options nennt alle.`);
    if (svg === undefined) return { ...el, ...rest, ...(rest.ornament ? { art: null } : {}) } as Element;
    try {
      return { ...el, ...rest, ornament: "own", art: svgToArt(svg) } as Element;
    } catch (e) { return fail((e as Error).message); }
  }
  if (el.type === "shape") {
    const next = { ...el, ...rest } as ShapeElement;
    if (frame && next.shape !== "rect") fail("Einen Schmuckrahmen (frame) gibt es nur bei der Form rect.");
    return frame === undefined ? next : { ...next, frame: frameFor(next, frame, book) };
  }
  const next = { ...el, ...rest, effects: { ...el.effects, ...effects } } as PhotoElement;
  if (polaroid && frame) fail("Bitte nur einen Rahmen angeben: polaroid oder frame.");
  if (frame !== undefined) next.frame = frameFor(next, frame, book);
  if (frame) next.polaroid = null;
  if (polaroid) next.frame = null;
  if (polaroid !== undefined) next.polaroid = polaroid && { ...POLAROID, side: Math.round(next.w * 5) / 100, bottom: Math.round(next.w * 20) / 100, ...el.polaroid, ...polaroid };
  if (caption !== undefined) next.caption = caption && { text: "", ...captionStyle(book.style), ...el.caption, ...caption };
  if (caption?.text && !next.polaroid) fail("Eine Bildunterschrift (caption) braucht den Sofortbild-Rahmen (polaroid). Sonst nimm ein Textelement.");
  if (photo !== undefined) next.assetId = photo === null ? null : asset(photo).id;
  const a = next.assetId ? (photo ? asset(photo) : book.assets[next.assetId]) : undefined;
  const now = pictureRect(next), was = pictureRect(el);
  // Neues Foto oder neues Seitenverhältnis: Der alte Ausschnitt passt nicht mehr.
  if (crop) next.crop = crop;
  else if (a && (photo !== undefined || Math.abs(now.w / now.h - was.w / was.h) > 0.001)) next.crop = smartCrop(a, now);
  return next;
}

export function editElements(book: Book, o: z.infer<z.ZodObject<typeof editInput>>, asset: (key: string) => Asset, makeId: () => string): Book {
  const pages = [...book.pages];
  const locate = (index: number, id: string) => {
    pageAt(book, index);
    const elements = pages[index].elements;
    const at = elements.findIndex((e) => e.id === id);
    return at < 0 ? fail(`${pageLabel(book.print, index)}: Hier gibt es kein Element ${id}. read_page nennt die Kennungen.`) : { elements: [...elements], at };
  };
  const put = (index: number, elements: Element[]) => { pages[index] = { ...pages[index], elements }; };
  for (const { page: ref, id, set } of o.change) {
    const page = pageIndex(book, ref);
    const { elements, at } = locate(page, id);
    wrongFields(set, elements[at].type);
    const [el] = elements.splice(at, 1);
    elements.splice(set.layer === "front" ? elements.length : set.layer === "back" ? 0 : at, 0, patch(el, set, asset, book));
    put(page, elements);
  }
  for (const { page: ref, id } of o.remove) {
    const page = pageIndex(book, ref);
    const { elements, at } = locate(page, id);
    elements.splice(at, 1);
    put(page, elements);
  }
  for (const { page: ref, type, ...set } of o.add) {
    const page = pageIndex(book, ref);
    wrongFields(set, type);
    const target = pageAt(book, page);
    if (type === "shape" && !set.shape) fail("Bei einer Form fehlt die Angabe shape.");
    if (type === "ornament" && !set.ornament && !set.svg) fail("Bei einem Ornament fehlt die Angabe ornament oder svg.");
    const { colors, ornament } = book.style;
    const base = { id: makeId(), x: set.x, y: set.y, w: set.w, h: set.h, rotation: 0, opacity: 1, across: "no" as const };
    const blank = (): Element => {
      switch (type) {
        case "photo": return { ...PHOTO_DEFAULTS, ...base, type, border: { ...PHOTO_DEFAULTS.border }, assetId: null, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: { ...NO_EFFECTS } };
        case "text": return { ...TEXT_DEFAULTS, ...base, type, text: "", font: mainFont(book), sizePt: 14, color: readable(target.background) };
        case "shape": return { ...base, type, shape: "rect", fill: null, stroke: colors.accent, strokeWidth: 0.3, dashed: false, radius: 0, frame: null };
        case "ornament": return { ...base, type, ornament, art: null, color: colors.ornament, flip: false };
      }
    };
    put(page, [...pages[page].elements, elementSchema.parse(patch(blank(), set, asset, book))]);
  }
  return { ...book, pages };
}

export const backgroundInput = z.union([
  z.string().describe("Kennung aus list_design_options"),
  ...backgroundSchema.options.slice(0, 3) as [typeof backgroundSchema.options[0], typeof backgroundSchema.options[1], typeof backgroundSchema.options[2]],
  z.object({ type: z.literal("photo"), photo: z.string(), blur: unit.default(0.5), tint: color.default("#ffffff"), tintOpacity: unit.default(0.35) }),
]);
export function setBackground(book: Book, numbers: PageNumber[] | "all", value: z.infer<typeof backgroundInput>, asset: (key: string) => Asset): Book {
  let bg: Background;
  if (typeof value === "string") bg = backgroundById(value);
  else if (value.type === "photo") { const { photo, ...rest } = value; bg = { ...rest, assetId: asset(photo).id }; }
  else bg = value;
  const targets = numbers === "all" ? null : numbers.map((n) => pageIndex(book, n));
  for (const i of targets ?? []) pageAt(book, i);
  return { ...book, pages: book.pages.map((p, i) => ((targets ? targets.includes(i) : !p.locked) ? { ...p, background: bg } : p)) };
}

export const pagesInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), count: z.number().int().min(1).max(100), after: z.number().int().min(0).max(300).optional().describe("Seite, hinter der eingefügt wird; 0 für ganz vorn (im Innenteil), ohne Angabe am Ende") }),
  z.object({ action: z.literal("remove"), pages: z.array(insideNumber).min(1).max(300) }),
  z.object({ action: z.literal("move"), page: insideNumber, to: insideNumber }),
]);
export function changePages(book: Book, o: z.infer<typeof pagesInput>, makeId: () => string): Book {
  let pages = [...book.pages];
  const c = coverPages(book.print);
  if (o.action === "add") {
    const at = o.after === undefined ? pages.length : o.after === 0 ? c : pageIndex(book, o.after) + 1;
    pages.splice(at, 0, ...Array.from({ length: o.count }, () => emptyPage(makeId())));
  } else if (o.action === "remove") {
    const gone = o.pages.map((n) => pageIndex(book, n));
    for (const i of gone) pageAt(book, i);
    pages = pages.filter((_, i) => !gone.includes(i));
  } else {
    const from = pageIndex(book, o.page), to = pageIndex(book, o.to);
    pageAt(book, from);
    pages.splice(to, 0, ...pages.splice(from, 1));
  }
  const m = book.print.pageMultiple;
  if (pages.length < c + 2 || pages.length > 300 + c || (pages.length - c) % m) fail(`Das ergäbe ${pages.length - c} ${c ? "Innenseiten" : "Seiten"}. Erlaubt sind 2 bis 300 in Schritten von ${m}.`);
  return { ...book, pages };
}

// Ohne Vorgabewerte, sonst setzte jede Teiländerung die nicht genannten Felder zurück.
export const printInput = z.object({ ...printSchema.shape, pageMultiple: printSchema.shape.pageMultiple.unwrap(), cover: coverSchema.nullable().describe("eigener Umschlagbogen mit Buchrücken, null für keinen; Werte je Druckerei unter „druckvorlagen“") }).partial().strict();
export function setPrint(book: Book, settings: z.infer<typeof printInput>, makeId: () => string): Book {
  const print = printSchema.parse({ ...book.print, ...settings });
  return { ...book, ...reformat(book, print, makeId) };
}

export const designInput = z.object({
  page: pageNumber.describe("Seitenzahl wie im Editor, bei Doppelseiten eine der beiden Seiten; „titel“ und „rueckseite“ nur bei Büchern mit eigenem Umschlag"),
  design: z.string().describe("Kennung einer Gestaltung aus list_design_options"),
  photos: z.array(z.string()).max(MAX_PHOTOS).describe("Foto-Kennungen in der Reihenfolge der Gestaltung, das große Foto zuerst"),
  frame: z.enum(FRAMES).optional().describe("Schmuckrahmen statt der Sofortbilder; ohne Angabe wie in der Gestaltung vorgesehen"),
  texts: z.object({ overline: z.string().max(200), title: z.string().max(200), subtitle: z.string().max(400), body: z.string().max(4000), caption: z.string().max(300) }).partial().strict().default({}).describe("Texte je Rolle; weggelassene Rollen bleiben leer"),
}).strict();
export function applyDesigns(book: Book, list: z.infer<typeof designInput>[], asset: (key: string) => Asset, makeId: () => string, metrics: GetMetrics): { book: Book; tight: { seite: PageNumber; text: string }[] } {
  let pages = book.pages;
  const done = new Set<number>();
  const tight: { seite: PageNumber; text: string }[] = [];
  for (const want of list) {
    const design = designById(want.design) ?? fail(`Die Gestaltung „${want.design}“ gibt es nicht. list_design_options nennt alle.`);
    const index = pageIndex(book, want.page), label = pageLabel(book.print, index);
    pageAt(book, index);
    if (want.photos.length > design.photos) fail(`${label}: Die Gestaltung „${design.id}“ fasst ${design.photos} Fotos, angegeben sind ${want.photos.length}.`);
    const alien = Object.entries(want.texts).filter(([k, v]) => v?.trim() && !design.texts.some((t) => t === k)).map(([k]) => k);
    if (alien.length) fail(`${label}: Die Gestaltung „${design.id}“ hat keinen Platz für ${alien.join(", ")}.`);
    const at = designPages(design, pages.length, index, !!book.print.cover) ?? fail(`${label} gehört zu keiner Doppelseite, „${design.id}“ braucht eine.`);
    for (const i of at) {
      pageAt(book, i);
      if (done.has(i)) fail(`${pageLabel(book.print, i)} kommt mehrfach vor.`);
      done.add(i);
    }
    const r = placeDesign({ ...book, pages }, index, { design, photos: want.photos.map(asset), texts: want.texts, frame: want.frame, makeId, metrics });
    pages = r.pages;
    tight.push(...r.tight.map((text) => ({ seite: want.page, text })));
  }
  return { book: { ...book, pages }, tight };
}

const role = styleSchema.shape.roles.shape.body;
export const styleInput = {
  style: z.string().max(40).optional().describe("Kennung eines Buchstils aus list_design_options; ohne Angabe bleibt der jetzige Grundstil"),
  colors: styleSchema.shape.colors.partial().strict().optional().describe("abweichende Farben"),
  ornament: z.string().max(40).optional().describe("Leitmotiv für Gestaltungen"),
  roles: z.object({ overline: role.partial().strict(), title: role.partial().strict(), subtitle: role.partial().strict(), body: role.partial().strict(), caption: role.partial().strict() }).partial().strict().optional().describe("Abweichungen je Textrolle; color nennt eine Farbe der Palette"),
};
/** Der künftige Stil des Buchs; Größen folgen dem Buchformat. */
export function nextStyle(book: Book, o: z.infer<z.ZodObject<typeof styleInput>>): BookStyle {
  const preset = o.style === undefined ? null : (styleById(o.style)?.value ?? fail(`Den Buchstil „${o.style}“ gibt es nicht. Vorhanden: ${STYLES.map((s) => s.value.id).join(", ")}.`));
  if (o.ornament && !ORNAMENTS[o.ornament]) fail(`Das Ornament „${o.ornament}“ gibt es nicht. list_design_options nennt alle.`);
  const base = preset ? sizedStyle(preset, book.print) : book.style;
  const own = o.colors || o.ornament || o.roles;
  return styleSchema.parse({
    id: own ? "eigen" : base.id, ornament: o.ornament ?? base.ornament, colors: { ...base.colors, ...o.colors },
    roles: Object.fromEntries(TEXT_ROLES.map((r) => [r, { ...base.roles[r], ...o.roles?.[r] }])),
  });
}
export const setStyle = (book: Book, style: BookStyle, metrics: GetMetrics): Book => ({ ...book, style, pages: restyle(book.pages, book.style, style, metrics) });
