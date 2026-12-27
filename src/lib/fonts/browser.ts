"use client";
import type { GetMetrics, Metrics } from "../render/text";
import { faceKey, fontFiles, resolveFace, type CustomFont } from "./catalog";

type State = Metrics | "loading" | "failed";
const faces = new Map<string, State>();
const listeners = new Set<() => void>();
let custom: CustomFont[] = [];
let version = 0;
const bump = () => { version++; listeners.forEach((l) => l()); };

export const setCustomFonts = (list: CustomFont[]) => { custom = list; };
export const fontVersion = () => version;
export const subscribeFonts = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

async function load(key: string, family: string, bold: boolean, italic: boolean) {
  const own = custom.find((f) => f.family === family);
  const files = own ? [{ path: `/api/fonts/${own.id}/file`, range: undefined }] : fontFiles(family, bold, italic);
  if (!files) throw new Error("unbekannte Schrift");
  const face = resolveFace(family, bold, italic);
  const [{ metricsFrom }, ...data] = await Promise.all([
    import("./metrics"),
    ...files.map(async (f) => {
      const res = await fetch(f.path);
      if (!res.ok) throw new Error(`${f.path}: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }),
  ]);
  await Promise.all(data.map(async (d, i) => {
    const css = new FontFace(family, d.slice().buffer, { weight: face?.bold ? "700" : "400", style: face?.italic ? "italic" : "normal", unicodeRange: files[i].range });
    document.fonts.add(await css.load());
  }));
  faces.set(key, metricsFrom(data));
}

/** Liefert Maße, sobald die Schrift geladen ist, und stößt das Laden beim ersten Bedarf an. */
export const browserMetrics: GetMetrics = (family, bold, italic) => {
  const face = resolveFace(family, bold, italic);
  const key = faceKey(family, face?.bold ?? false, face?.italic ?? false);
  const state = faces.get(key);
  if (!state) {
    faces.set(key, "loading");
    load(key, family, bold, italic).catch(() => faces.set(key, "failed")).finally(bump);
  }
  return typeof state === "object" ? state : null;
};

/** Für die Druckprüfung: wartet, bis alle genannten Schriften geladen oder gescheitert sind. */
export async function ensureFonts(list: { font: string; bold: boolean; italic: boolean }[]) {
  for (const f of list) browserMetrics(f.font, f.bold, f.italic);
  while ([...faces.values()].includes("loading")) await new Promise<void>((r) => { const off = subscribeFonts(() => { off(); r(); }); });
}
