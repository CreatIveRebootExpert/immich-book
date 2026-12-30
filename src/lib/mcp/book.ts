import "server-only";
import type { AccessToken, Project, User } from "@prisma/client";
import { hideNames, type Privacy } from "../ai/plan";
import { HttpError } from "../api";
import { leftOut } from "../book/blocked";
import type { Asset, Book } from "../book/types";
import { sha256 } from "../crypto";
import { preflight } from "../export/preflight";
import { loadFonts, usedFonts } from "../fonts/server";
import { albumAssets, knownPeople } from "../immich/assets";
import { blockedPeople, ownProject, readBook, saveByAgent, seriesSettings } from "../projects";
import { annotate } from "../selection";
import { EditError, finish, pageRef } from "./edits";

export type Agent = { user: User; token: AccessToken };
/** Ein Buch, wie es der Agent sehen darf. `say` geht über jeden freien Text, bevor er in eine Antwort kommt. */
export type OpenBook = { project: Project; book: Book; privacy: Privacy; people: string[]; say: (text: string) => string; key: (assetId: string) => string };

export async function openBook(agent: Agent, id: string): Promise<OpenBook> {
  const project = await ownProject(agent.user, id);
  const book = readBook(project);
  const privacy = { names: project.aiAllowNames, images: project.aiAllowImages };
  const people = privacy.names ? [] : await knownPeople(agent.user, book.assets);
  return {
    project, book, privacy, people, say: (t) => (privacy.names ? t : hideNames(t, people)),
    // Kurz, je Buch verschieden und ohne Rückschluss auf Immich-IDs
    key: (assetId) => `f${sha256(`${project.id}|${assetId}`).slice(0, 10)}`,
  };
}

export function needImages(o: OpenBook) {
  if (!o.privacy.images) throw new HttpError(403, "Für dieses Buch sind Bilder nicht freigegeben. Das kann nur der Mensch im Editor unter „Freigaben“ ändern.", "images_not_allowed");
}

export async function albumOf(agent: Agent, o: OpenBook, ids?: string[]): Promise<Asset[]> {
  if (!o.project.albumId) throw new HttpError(422, "Dem Buch ist kein Album zugeordnet.");
  return annotate(agent.user, await albumAssets(agent.user, o.project.albumId, ids), blockedPeople(o.project), seriesSettings(o.project));
}

/** Löst Foto-Kennungen auf: zuerst im Buch, sonst im Album. Andere Fotos sind nicht erreichbar, gesperrte auch nicht. */
export async function resolvePhotos(agent: Agent, o: OpenBook, keys: string[]): Promise<(key: string) => Asset> {
  const found = new Map(Object.values(o.book.assets).map((a) => [o.key(a.id), a]));
  // Ältere Bücher kennen die Personen ihrer Fotos noch nicht, mit Sperrliste zählt daher das Album.
  if (keys.length && (blockedPeople(o.project).length || keys.some((k) => !found.has(k)))) for (const a of await albumOf(agent, o)) found.set(o.key(a.id), a);
  const missing = [...new Set(keys.filter((k) => !found.has(k)))];
  if (missing.length) throw new EditError(`Diese Fotos gibt es im Album nicht: ${missing.slice(0, 10).join(", ")}. list_photos nennt die Kennungen.`);
  const refused = [...new Set(keys.filter((k) => leftOut(found.get(k)!)))];
  if (refused.length) throw new EditError(`Auf diesen Fotos ist eine gesperrte Person: ${refused.slice(0, 10).join(", ")}. Die Liste ändert nur der Mensch.`);
  return (k) => found.get(k)!;
}

/** Wie die Druckprüfung im Editor, aber mit Foto-Kennungen statt Dateinamen. */
export async function check(agent: Agent, o: OpenBook, book: Book) {
  const assets = Object.fromEntries(Object.entries(book.assets).map(([id, a]) => [id, { ...a, name: o.key(id), faces: a.faces?.map((f) => ({ ...f, name: o.privacy.names ? f.name : null })) }]));
  const { metrics } = await loadFonts(agent.user.id, usedFonts(book));
  return preflight({ ...book, assets }, metrics).map((i) => ({ stufe: i.level === "error" ? "Fehler" : "Hinweis", ...(i.page === null ? {} : { seite: pageRef(book.print, i.page) }), ...(i.elementId ? { element: i.elementId } : {}), meldung: o.say(i.message) }));
}

export function needRevision(o: OpenBook, revision: number) {
  if (o.project.revision !== revision) throw new HttpError(409, `Das Buch wurde inzwischen geändert und steht bei Revision ${o.project.revision}, nicht ${revision}. Lies die betroffenen Seiten neu, bevor du weitermachst.`, "conflict");
}
/** „[Person]“ ist nur unser Platzhalter und darf nicht als Text ins Buch zurückwandern. */
export function noPlaceholder(...texts: (string | undefined)[]) {
  if (texts.some((t) => t && /\[Person\]/i.test(t))) throw new EditError("„[Person]“ steht für einen verborgenen Namen und darf nicht ins Buch. Lass den Text unverändert oder formuliere ihn ohne Namen.");
}

const MAX_HINTS = 30;
/** Einziger Weg, auf dem ein Agent ein Buch ändert. */
export async function changeBook(agent: Agent, id: string, revision: number, edit: (o: OpenBook) => Promise<{ book: Book; info?: object }>, snapshot?: string) {
  const o = await openBook(agent, id);
  needRevision(o, revision);
  const { book, info } = await edit(o);
  const next = finish(o.book, book);
  const before = new Set(o.book.pages.map((p) => JSON.stringify(p)));
  const pages = next.pages.flatMap((p, i) => (before.has(JSON.stringify(p)) ? [] : [pageRef(next.print, i)]));
  if (JSON.stringify(next) === JSON.stringify(o.book)) return { revision, geaendert: false, ...info };
  const saved = await saveByAgent(agent.token, o.project, next, snapshot);
  if (saved === null) throw new HttpError(409, "Das Buch wurde gerade gleichzeitig geändert. Lies es neu und versuche es noch einmal.", "conflict");
  const all = JSON.stringify(next.print) !== JSON.stringify(o.book.print);
  const hints = (await check(agent, o, next)).filter((h) => all || h.seite === undefined || pages.includes(h.seite));
  return { revision: saved, geaenderte_seiten: pages, ...info, hinweise: hints.slice(0, MAX_HINTS), ...(hints.length > MAX_HINTS ? { weitere_hinweise: hints.length - MAX_HINTS } : {}) };
}
