import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { spineText } from "../book/cover";
import { textsOf } from "../book/parts";
import type { Book } from "../book/types";
import { db } from "../db";
import { dataPath } from "../files";
import type { GetMetrics, Metrics } from "../render/text";
import { faceKey, fontFiles, resolveFace } from "./catalog";
import { metricsFrom } from "./metrics";

export type ServerFont = { url: string; data: Buffer; css: string };
/** Lädt genau die benötigten Schnitte, für Umbruch und Einbettung aus derselben Datei. */
export async function loadFonts(userId: string, wanted: { font: string; bold: boolean; italic: boolean }[]): Promise<{ metrics: GetMetrics; files: ServerFont[] }> {
  const map = new Map<string, Metrics>();
  const files: ServerFont[] = [];
  for (const w of wanted) {
    const face = resolveFace(w.font, w.bold, w.italic);
    const key = faceKey(w.font, face?.bold ?? false, face?.italic ?? false);
    if (map.has(key)) continue;
    const own = face ? null : await db.font.findFirst({ where: { ownerId: userId, family: w.font } });
    const list = own ? [{ file: dataPath("fonts", own.file), range: undefined }] : fontFiles(w.font, w.bold, w.italic)?.map((f) => ({ file: path.join(process.cwd(), "public", f.path), range: f.range }));
    if (!list) continue;
    const data = await Promise.all(list.map((f) => readFile(f.file)));
    map.set(key, metricsFrom(data));
    data.forEach((d, i) => {
      const url = `http://book.invalid/font/${files.length}`;
      files.push({ url, data: d, css: `@font-face{font-family:'${w.font.replace(/['\\]/g, "")}';src:url(${url});font-weight:${face?.bold ? 700 : 400};font-style:${face?.italic ? "italic" : "normal"};${list[i].range ? `unicode-range:${list[i].range};` : ""}}` });
    });
  }
  return { files, metrics: (f, b, i) => { const face = resolveFace(f, b, i); return map.get(faceKey(f, face?.bold ?? false, face?.italic ?? false)) ?? null; } };
}
export const usedFonts = (book: Pick<Book, "pages" | "print" | "style">) => [...book.pages.flatMap((p) => p.elements.flatMap(textsOf)), ...[spineText(book.print, book.style)].filter((t) => t !== null)];
