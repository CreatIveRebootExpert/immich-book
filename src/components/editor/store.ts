"use client";
import { produce, type Draft } from "immer";
import { nanoid } from "nanoid";
import { create } from "zustand";
import { STYLES } from "@/lib/design/styles";
import type { SeriesSettings } from "@/lib/book/series";
import type { Asset, Book, BookStyle, Element, Page, PrintSettings } from "@/lib/book/types";
import type { CustomFont } from "@/lib/fonts/catalog";
import { api, ApiError } from "@/lib/fetcher";
import type { Features, Photo } from "@/lib/immich/types";

export type Doc = { print: PrintSettings; pages: Page[]; style: BookStyle };
export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
export type Project = { id: string; title: string; albumId: string | null; aiAllowImages: boolean; aiAllowNames: boolean; blockedPeople: string[]; series: SeriesSettings };
export type Icc = { id: string; name: string };
export type InitProps = { project: Project; revision: number; book: Book; fonts: CustomFont[]; icc: Icc[]; aiReady: boolean };

type State = {
  project: Project; fonts: CustomFont[]; icc: Icc[]; aiReady: boolean;
  doc: Doc; assets: Record<string, Asset>;
  past: Doc[]; future: Doc[]; base: Doc | null; lastKey: string | null;
  revision: number; save: SaveState; saveError: string;
  page: number; selection: string[]; cropping: string | null;
  photos: Photo[]; features: Features | null;
};
const HISTORY = 300;
const empty = {} as unknown;

export const useEditor = create<State>()(() => ({
  project: empty as Project, fonts: [], icc: [], aiReady: false, doc: { print: empty as PrintSettings, pages: [], style: STYLES[0].value }, assets: {}, past: [], future: [], base: null, lastKey: null,
  revision: 0, save: "saved", saveError: "", page: 0, selection: [], cropping: null, photos: [], features: null,
}));
const { getState: get, setState: set } = useEditor;
export const makeId = () => nanoid(10);

export function init(p: InitProps) {
  set({ ...p, book: undefined, doc: { print: p.book.print, pages: p.book.pages, style: p.book.style }, assets: p.book.assets, past: [], future: [], base: null, lastKey: null, save: "saved", saveError: "", page: 0, selection: [], cropping: null, photos: [], features: null } as Partial<State>);
}

/**
 * Einziger Weg, das Buch zu ändern. Aufeinanderfolgende Änderungen mit gleichem `key` (Regler, Tippen)
 * und alles zwischen begin() und commit() (Ziehen) bilden einen einzigen Undo-Schritt.
 */
export function change(recipe: (d: Draft<Doc>) => void, key: string | null = null) {
  const s = get();
  const next = produce(s.doc, recipe);
  if (next === s.doc) return;
  const merge = !!s.base || (key !== null && key === s.lastKey);
  set({ doc: next, past: merge ? s.past : [...s.past, s.doc].slice(-HISTORY), future: [], lastKey: key, save: s.save === "conflict" ? "conflict" : "dirty" });
}
export const begin = () => { if (!get().base) set({ base: get().doc }); };
export function commit() {
  const { base, doc, past } = get();
  if (base) set({ base: null, lastKey: null, past: base === doc ? past : [...past, base].slice(-HISTORY) });
}
export function cancelGesture() {
  const { base } = get();
  if (base) set({ base: null, doc: base });
}
function travel(from: "past" | "future") {
  const s = get();
  const target = s[from].at(-1);
  if (!target || s.base) return;
  const ids = new Set(target.pages.flatMap((p) => p.elements.map((e) => e.id)));
  set({
    doc: target, past: from === "past" ? s.past.slice(0, -1) : [...s.past, s.doc], future: from === "past" ? [...s.future, s.doc] : s.future.slice(0, -1),
    lastKey: null, cropping: null, selection: s.selection.filter((id) => ids.has(id)), page: Math.min(s.page, target.pages.length - 1), save: s.save === "conflict" ? "conflict" : "dirty",
  });
}
export const undo = () => travel("past");
export const redo = () => travel("future");

export const select = (selection: string[], page?: number) => set((s) => ({ selection, cropping: null, page: page ?? s.page, lastKey: null }));
export const goTo = (page: number) => set((s) => ({ page: Math.max(0, Math.min(s.doc.pages.length - 1, page)), selection: [], cropping: null }));

/** Ändert ein Element an beliebiger Stelle im Buch */
export function edit(ids: string[], fn: (el: Draft<Element>) => void, key: string | null = null) {
  change((d) => { for (const p of d.pages) for (const el of p.elements) if (ids.includes(el.id)) fn(el); }, key);
}
export const selected = (s: Pick<State, "doc" | "page" | "selection">): Element[] => s.doc.pages[s.page]?.elements.filter((e) => s.selection.includes(e.id)) ?? [];

export const addAssets = (list: Asset[]) => set((s) => ({ assets: { ...s.assets, ...Object.fromEntries(list.map((a) => [a.id, a])) } }));
const facesWanted = new Set<string>();
/** Merkt sich ein Foto sofort und ergänzt die Gesichter im Hintergrund. */
export function rememberAsset(photo: Photo) {
  const known = get().assets[photo.id];
  if (!known) addAssets([photo]);
  if (known?.faces || facesWanted.has(photo.id)) return;
  facesWanted.add(photo.id);
  api<{ assets: Asset[] }>(`/api/projects/${get().project.id}/assets`, { body: { ids: [photo.id] } })
    .then((r) => { addAssets(r.assets); set((s) => ({ save: s.save === "saved" ? "dirty" : s.save })); }, () => {})
    .finally(() => facesWanted.delete(photo.id));
}

/** Nur verwendete Fotos gehören ins gespeicherte Buch. */
export function currentBook(): Book {
  const { doc, assets } = get();
  const used: Record<string, Asset> = {};
  const keep = (id: string | null) => { if (id && assets[id]) used[id] = assets[id]; };
  for (const p of doc.pages) {
    if (p.background.type === "photo") keep(p.background.assetId);
    for (const e of p.elements) if (e.type === "photo") keep(e.assetId);
  }
  return { version: 1, print: doc.print, pages: doc.pages, assets: used, style: doc.style };
}

let saving: Promise<void> | null = null;
export function saveNow(): Promise<void> {
  if (saving) return saving.then(() => (get().save === "dirty" ? saveNow() : undefined));
  const { project, revision, save, base } = get();
  if ((save !== "dirty" && save !== "error") || base) return Promise.resolve();
  const { doc, assets } = get();
  set({ save: "saving" });
  saving = api<{ revision: number }>(`/api/projects/${project.id}`, { method: "PUT", body: { revision, book: currentBook() } })
    .then(
      (r) => set((s) => ({ revision: r.revision, saveError: "", save: s.doc === doc && s.assets === assets ? "saved" : "dirty" })),
      (e: unknown) => set({ save: e instanceof ApiError && e.code === "conflict" ? "conflict" : "error", saveError: (e as Error).message }),
    )
    .finally(() => { saving = null; });
  return saving;
}

/** Konflikt lösen: Der unterlegene Stand bleibt immer als Version erhalten. */
export async function resolveConflict(keep: "mine" | "theirs") {
  const { project } = get();
  const mine = currentBook();
  if (keep === "theirs") await api(`/api/projects/${project.id}/versions`, { body: { reason: "Eigener Stand vor Konflikt", book: mine } });
  else await api(`/api/projects/${project.id}/versions`, { body: { reason: "Anderer Stand vor Konflikt" } });
  const server = await api<{ revision: number; book: Book }>(`/api/projects/${project.id}`);
  if (keep === "mine") {
    set({ revision: server.revision, save: "dirty" });
    return saveNow();
  }
  loadBook(server.book);
  set({ revision: server.revision, save: "saved" });
}
/** Ersetzt den Inhalt als ein Undo-Schritt, etwa für Versionen und Vorschläge. */
export function loadBook(book: Pick<Book, "print" | "pages" | "assets" | "style">) {
  addAssets(Object.values(book.assets));
  change((d) => { d.print = book.print; d.pages = book.pages; d.style = book.style; });
  set((s) => ({ selection: [], cropping: null, page: Math.min(s.page, book.pages.length - 1) }));
}

/** Übernimmt einen neueren Stand vom Server, solange hier nichts Ungespeichertes liegt. Rückgängig führt zum vorigen Stand. */
export async function followServer() {
  const { project, revision, save, base } = get();
  if (save !== "saved" || base) return;
  const r = await api<{ revision: number; book?: Book }>(`/api/projects/${project.id}?since=${revision}`).catch(() => null);
  const now = get();
  if (!r?.book || now.save !== "saved" || now.base || now.revision !== revision || now.project.id !== project.id) return;
  loadBook(r.book);
  set({ revision: r.revision, save: "saved" });
}
