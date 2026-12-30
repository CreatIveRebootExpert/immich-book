import "server-only";
import { nanoid } from "nanoid";
import sharp from "sharp";
import type { Project, User } from "@prisma/client";
import { serverDetail, serverWorld } from "../geo/server";
import { tripWorld, composeBook, fixedTitles, TooFewPages } from "../book/setup";
import type { Asset, Book, Page } from "../book/types";
import { styleFonts } from "../design/apply";
import { loadFonts, usedFonts } from "../fonts/server";
import { albumAssets, knownPeople, mapLimit } from "../immich/assets";
import { onlyKept } from "../imaging/keep";
import { screenSource } from "../imaging/source";
import { usable } from "../layout/solver";
import { arrangeBook, type Arranged, type ChapterTexts } from "../layout/chapters";
import { blockedPeople, seriesSettings } from "../projects";
import { annotate } from "../selection";
import type { GetMetrics } from "../render/text";
import { AiError, ask, MAX_TOKENS, PRICE, type Image } from "./claude";
import { anthropicKeyFor } from "./key";
import { applyTexts, buildPages, chapterTexts, describeChapter, fillGaps, split, textFields, type Part, type Privacy } from "./plan";
import { CHAPTERS_SYSTEM, chaptersPrompt, LAYOUT_SYSTEM, layoutPrompt, TEXTS_SYSTEM, textPhotos, textsPrompt } from "./prompts";
import { chaptersSchema, planSchema, textsSchema, type AiEstimate, type AiRequest, type AiResult } from "./schema";

const IMAGE_EDGE = 512;
const PART_SIZE = { metadata: 100, images: 40 };
const CHAPTER_TOKENS = 8000;

type Chapters = { list: Arranged["chapters"]; arrange: (texts?: ChapterTexts, metrics?: GetMetrics) => Arranged };
type Job = { system: string; prompt: (before: string[]) => string; photos: Asset[]; pages: number; part?: Part; chapters?: Chapters };
type Prepared = { jobs: Job[]; privacy: Privacy; title: string; people: string[] };

/** Stellt zusammen, was gesendet würde. Fragt nur Immich, nicht Claude. */
export async function prepare(user: User, project: Project, book: Book, req: AiRequest): Promise<Prepared> {
  const privacy: Privacy = { names: project.aiAllowNames, images: project.aiAllowImages };
  if (!project.albumId) throw new AiError("Dem Buch ist kein Album zugeordnet.");
  const album = await annotate(user, await albumAssets(user, project.albumId, undefined, !!req.setup?.trip), blockedPeople(project), seriesSettings(project));
  // Koordinaten bleiben außerhalb des Buchs.
  for (const { gps, ...a } of album) { void gps; book.assets[a.id] = a; }
  const allowed = usable(album);
  const people = privacy.names ? [] : await knownPeople(user, book.assets);
  const common = { book, title: project.title, people, privacy, wish: req.wish };
  if (req.mode === "chapters") {
    const { setup } = req;
    const world = setup?.chapters === "trip" ? await tripWorld(album, setup, serverWorld, serverDetail) : null;
    const arrange = (texts?: ChapterTexts, metrics?: GetMetrics) => {
      const shared = { title: project.title, makeId: () => nanoid(10), texts, metrics };
      return setup ? composeBook({ ...shared, book, photos: album, setup, world }) : arrangeBook({ ...shared, pages: book.pages, photos: album, print: book.print, style: book.style, variety: req.variety });
    };
    let list: Arranged["chapters"];
    try { list = arrange().chapters; } catch (e) { throw e instanceof TooFewPages ? new AiError(e.message) : e; }
    if (!list.length) throw new AiError("Hier gibt es keine Kapitel: Die Fotos hängen zeitlich zusammen oder das Buch hat dafür zu wenige Seiten. Wähle „Ganzes Buch“.");
    const fixed = setup ? fixedTitles(album, setup) : {};
    const chapters = list.map((c, i) => describeChapter(c.assets, `k${i + 1}`, privacy, people, fixed[c.id]));
    // Die sparsame Variante sendet nie Bilder, auch wenn sie freigegeben sind.
    return { privacy: { ...privacy, images: false }, people, title: project.title, jobs: [{ system: CHAPTERS_SYSTEM, prompt: () => chaptersPrompt({ ...common, chapters }), photos: list.flatMap((c) => c.assets), pages: list.length, chapters: { list, arrange } }] };
  }
  if (req.mode === "texts") {
    const fields = textFields(book);
    if (!fields.length) throw new AiError("Auf den nicht gesperrten Seiten gibt es keine Textfelder. Lege zuerst welche an, zum Beispiel über eine Vorlage mit Bildtext.");
    return { privacy, people, title: project.title, jobs: [{ system: TEXTS_SYSTEM, prompt: () => textsPrompt(common), photos: textPhotos(book), pages: fields.length }] };
  }
  const placed = (skip: (i: number) => boolean) => new Set(book.pages.flatMap((p, i) => (skip(i) ? [] : p.elements.flatMap((e) => (e.type === "photo" && e.assetId ? [e.assetId] : [])))));
  let parts: Part[];
  if (req.mode === "page") {
    const page = book.pages[req.page];
    if (!page) throw new AiError("Diese Seite gibt es nicht.");
    if (page.locked) throw new AiError("Diese Seite ist gesperrt.");
    const own = [...new Set(page.elements.flatMap((e) => (e.type === "photo" && e.assetId && book.assets[e.assetId] ? [book.assets[e.assetId]] : [])))];
    const elsewhere = placed((i) => i === req.page);
    const photos = own.length ? own : allowed.filter((a) => !elsewhere.has(a.id)).slice(0, PART_SIZE.images);
    if (!photos.length) throw new AiError("Für diese Seite sind keine Fotos übrig.");
    parts = [{ photos, slots: [req.page] }];
  } else {
    const locked = placed((i) => !book.pages[i].locked);
    const slots = book.pages.flatMap((p, i) => (p.locked || (book.print.cover && i === 1) ? [] : [i]));
    const photos = allowed.filter((a) => !locked.has(a.id));
    if (!slots.length) throw new AiError("Alle Seiten sind gesperrt.");
    if (!photos.length) throw new AiError("Im Album sind keine Fotos übrig.");
    parts = split(photos, slots, privacy.images ? PART_SIZE.images : PART_SIZE.metadata);
  }
  return {
    privacy, people, title: project.title,
    jobs: parts.map((part, i) => ({ system: LAYOUT_SYSTEM, photos: part.photos, pages: part.slots.length, part, prompt: (before) => layoutPrompt({ ...common, part, single: req.mode === "page", number: i + 1, of: parts.length, before }) })),
  };
}

/** Schätzt rein rechnerisch, ohne etwas an Anthropic zu senden. */
export function estimate(p: Prepared): AiEstimate {
  let inputTokens = 0, outputTokens = 0, maxOutput = 0, chapters = 0;
  for (const j of p.jobs) {
    inputTokens += Math.ceil((j.system.length + j.prompt([]).length) / 2.6) + 600;
    if (p.privacy.images) for (const a of j.photos) { const s = Math.min(1, IMAGE_EDGE / Math.max(a.width, a.height)); inputTokens += Math.ceil((a.width * s * a.height * s) / 750) + 12; }
    outputTokens += j.chapters ? 600 + j.pages * 150 : 3000 + j.pages * 130;
    maxOutput += j.chapters ? CHAPTER_TOKENS : MAX_TOKENS;
    chapters += j.chapters?.list.length ?? 0;
  }
  const photos = p.jobs.reduce((n, j) => n + j.photos.length, 0);
  return {
    photos, images: p.privacy.images ? photos : 0, parts: p.jobs.length, chapters, inputTokens, outputTokens,
    cost: inputTokens * PRICE.input + outputTokens * PRICE.output, maxCost: inputTokens * PRICE.input * 1.3 + maxOutput * PRICE.output,
  };
}

/** Verkleinert und ohne EXIF; wird nur nach Freigabe im Projekt aufgerufen. */
async function images(user: User, photos: Asset[], signal: AbortSignal): Promise<Image[]> {
  return mapLimit(photos, 6, async (p, i) => {
    signal.throwIfAborted();
    const source = await onlyKept(await screenSource(user, p.id), p.avoid?.keep);
    const jpeg = await sharp(source).autoOrient().resize({ width: IMAGE_EDGE, height: IMAGE_EDGE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
    return { alias: `f${i + 1}`, jpeg };
  });
}

export async function generate(user: User, book: Book, req: AiRequest, p: Prepared, signal: AbortSignal, progress: (text: string, done: number, total: number) => void): Promise<AiResult> {
  const total = p.jobs.reduce((n, j) => n + j.pages, 0);
  const makeId = () => nanoid(10);
  const apiKey = anthropicKeyFor(user);
  let cost = 0, before = 0, lost = 0;
  let built = new Map<number, Page>();
  const unused: Asset[] = [];
  const story: string[] = [];
  const result = (pages: Map<number, Page>, note: string): AiResult => ({ pages: [...pages].map(([index, page]) => ({ index, page })).sort((a, b) => a.index - b.index), note, cost });

  for (const [n, job] of p.jobs.entries()) {
    signal.throwIfAborted();
    const label = p.jobs.length > 1 ? `Abschnitt ${n + 1} von ${p.jobs.length}: ` : "";
    if (p.privacy.images) progress(`${label}Bilder werden verkleinert …`, before, total);
    const pics = p.privacy.images ? await images(user, job.photos, signal) : [];
    progress(`${label}Claude plant …`, before, total);
    let seen = 0;
    const onText = (key: string) => (all: string) => {
      const now = Math.min(job.pages, all.split(key).length - 1);
      if (now > seen) { seen = now; progress(`${label}Claude schreibt …`, before + now, total); }
    };
    if (job.chapters) {
      const { value, cost: c } = await ask({ apiKey, system: job.system, prompt: job.prompt([]), images: pics, schema: chaptersSchema, signal, onText: onText('"id"'), effort: "low", maxTokens: CHAPTER_TOKENS });
      cost += c;
      const texts = chapterTexts(value, job.chapters.list);
      const written = Object.values(texts).filter((t) => t.body).length;
      if (!written) throw new AiError("Claude hat keine verwertbaren Kapiteltexte geliefert. Bitte noch einmal versuchen.");
      const { metrics } = await loadFonts(user.id, styleFonts(book.style));
      const r = job.chapters.arrange(texts, metrics);
      return result(new Map(r.pages.flatMap((page, i) => (page === book.pages[i] ? [] : [[i, page] as const]))), [
        `${written} von ${job.chapters.list.length} Kapiteltexten geschrieben.`,
        r.tight.length ? `Auf ${r.tight.length} Seiten passt ein Text nicht ganz.` : "", r.omitted ? `${r.omitted} Fotos nicht verwendet.` : "",
      ].filter(Boolean).join(" "));
    }
    if (!job.part) {
      const { value, cost: c } = await ask({ apiKey, system: job.system, prompt: job.prompt([]), images: pics, schema: textsSchema, signal, onText: onText('"id"') });
      cost += c;
      const { metrics } = await loadFonts(user.id, usedFonts(book));
      const r = applyTexts(value, book, metrics);
      return result(r.pages, `${r.changed} ${r.changed === 1 ? "Text" : "Texte"} neu geschrieben.${r.tooLong ? ` ${r.tooLong} passten nicht in ihren Rahmen und bleiben unverändert.` : ""}`);
    }
    const { value, cost: c } = await ask({ apiKey, system: job.system, prompt: job.prompt(story), images: pics, schema: planSchema, signal, onText: onText('"template"') });
    cost += c;
    before += job.pages;
    const r = buildPages(value, job.part, book, makeId);
    for (const x of r.pages) built.set(...x);
    unused.push(...r.unused);
    lost += r.lostTexts;
    story.splice(0, Infinity, ...value.pages.slice(-6).map((x) => `${x.template}, Hintergrund ${x.background || "unverändert"}${x.title ? `, Titel „${x.title}“` : ""}`));
  }
  const slots = p.jobs.flatMap((j) => j.part!.slots);
  let filled = 0;
  if (req.mode === "book") { const r = fillGaps(book, built, slots, unused, p.title, makeId); built = r.pages; filled = r.filled; }
  if (!built.size) throw new AiError("Claude hat keine verwertbare Seite geliefert. Bitte noch einmal versuchen.");
  const shown = new Set([...built.values()].flatMap((x) => x.elements.flatMap((e) => (e.type === "photo" ? [e.assetId] : []))));
  const left = p.jobs.flatMap((j) => j.photos).filter((a) => !shown.has(a.id)).length;
  return result(built, [
    `${built.size} ${built.size === 1 ? "Seite" : "Seiten"} gestaltet, ${left ? `${left} Fotos nicht verwendet` : "alle Fotos verwendet"}.`,
    filled ? `${filled} Seiten hat die regelbasierte Anordnung ergänzt.` : "", lost ? `${lost} Texte fanden in keiner passenden Vorlage Platz.` : "",
  ].filter(Boolean).join(" "));
}
