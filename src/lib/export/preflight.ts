import { visibleFaces } from "../book/blocked";
import { bleedRect, bounds, contains, coverPages, distance, effectiveDpi, faceOnPage, gutterRect, overlaps, pagePrint, pageSide, pitch, safeRect } from "../book/geometry";
import type { Book, PhotoElement } from "../book/types";
import { spineText } from "../book/cover";
import { textsOf } from "../book/parts";
import { artOf } from "../design/ornaments";
import { layoutText, type GetMetrics } from "../render/text";

export type Issue = { level: "error" | "warn"; code: string; page: number | null; elementId?: string; message: string };

/** Prüft das Buch gegen seine Druckvorgaben. Fehler sperren den Export nicht, müssen aber bestätigt werden. */
const loose = (e: PhotoElement) => (!!e.polaroid || !!e.frame) && e.rotation !== 0;

export function preflight(book: Book, metrics: GetMetrics): Issue[] {
  const { print: whole } = book;
  const out: Issue[] = [];
  const count = book.pages.length - coverPages(whole);
  if (count % whole.pageMultiple) out.push({ level: "error", code: "page-count", page: null, message: `Die Seitenzahl ${count} ist kein Vielfaches von ${whole.pageMultiple}.` });
  if (whole.colorMode === "cmyk" && !whole.iccProfileId) out.push({ level: "error", code: "no-profile", page: null, message: "Für CMYK ist kein Farbprofil gewählt." });

  if (whole.cover && !whole.cover.spine) out.push({ level: "error", code: "spine", page: null, message: "Die Bundstärke fehlt. Die Druckerei nennt sie passend zu Seitenzahl und Papier; einzutragen unter „Druck“." });
  const back = spineText(whole, book.style);
  if (back) {
    const face = metrics(back.font, back.bold, back.italic);
    if (whole.cover!.spine < 6) out.push({ level: "warn", code: "spine-text", page: null, message: "Der Buchrücken ist für einen Text sehr schmal." });
    if (face && layoutText(back, face).overflow) out.push({ level: "error", code: "spine-text", page: null, message: "Der Rückentext passt nicht auf den Buchrücken." });
    const missing = face?.missing?.(back.text) ?? [];
    if (missing.length) out.push({ level: "error", code: "glyph", page: null, message: `Der Schrift „${back.font}“ fehlen Zeichen für den Buchrücken: ${missing.slice(0, 8).join(" ")}` });
  }

  book.pages.forEach((page, index) => {
    const print = pagePrint(whole, index);
    const trim = { x: 0, y: 0, w: print.width, h: print.height };
    const side = pageSide(index);
    const add = (level: Issue["level"], code: string, message: string, elementId?: string) => out.push({ level, code, page: index, elementId, message });
    if (!page.elements.length && page.background.type !== "photo") add("warn", "empty-page", "Die Seite ist leer.");
    if (page.background.type === "photo" && !book.assets[page.background.assetId]) add("error", "missing", "Das Hintergrundfoto fehlt.");
    const photos: PhotoElement[] = [];
    for (const el of page.elements) {
      const b = bounds(el);
      if (!overlaps(b, trim)) {
        add("warn", "outside", "Ein Element liegt vollständig außerhalb der Seite.", el.id);
        continue;
      }
      // Wer bis an die Schnittkante reicht, muss den Beschnitt ganz füllen, sonst blitzt Papier auf.
      const checkBleed = (what: string) => {
        if (el.rotation || print.bleed <= 0) return;
        const full = bleedRect(print);
        const near = 0.5;
        const short = (edge: number, cut: number, outer: number) => (outer < cut ? edge <= cut + near && edge > outer + 0.05 : edge >= cut - near && edge < outer - 0.05);
        if (short(b.x, 0, full.x) || short(b.y, 0, full.y) || short(b.x + b.w, print.width, print.width + print.bleed) || short(b.y + b.h, print.height, print.height + print.bleed))
          add("warn", "bleed", `${what} reicht bis zur Schnittkante, füllt aber den Beschnitt nicht.`, el.id);
      };
      for (const t of textsOf(el)) {
        if (!t.text.trim()) { add("warn", "empty-text", "Ein Textfeld ist leer.", el.id); continue; }
        const face = metrics(t.font, t.bold, t.italic);
        if (!face) add("error", "font", `Die Schrift „${t.font}“ ist nicht verfügbar.`, el.id);
        else if (layoutText(t, face).overflow) add("error", "overflow", el.type === "text" ? "Ein Text passt nicht in seinen Rahmen." : "Eine Bildunterschrift passt nicht auf ihren Papierstreifen.", el.id);
        const missing = face?.missing?.(t.text) ?? [];
        if (missing.length) add("error", "glyph", `Der Schrift „${t.font}“ fehlen Zeichen: ${missing.slice(0, 8).join(" ")}`, el.id);
        if (el.type === "text" && !contains(safeRect(print, side), b)) add("error", "text-safe", "Ein Text ragt in den Sicherheitsabstand oder die Falzzone.", el.id);
      }
      if (el.type === "ornament" && !artOf(el)) add("error", "ornament", "Ein Ornament ist unbekannt und wird nicht gedruckt.", el.id);
      if (el.type === "shape" && el.shape === "rect" && el.fill) checkBleed("Eine Fläche");
      if (el.type !== "photo") continue;
      if (!el.assetId) { add("error", "empty-frame", "Ein Fotorahmen ist leer.", el.id); continue; }
      const asset = book.assets[el.assetId];
      if (!asset) { add("error", "missing", "Ein Foto fehlt.", el.id); continue; }
      photos.push(el);
      const dpi = Math.round(effectiveDpi(asset, el));
      if (dpi < print.minDpi) add(dpi < print.minDpi * 0.6 ? "error" : "warn", "dpi", `„${asset.name}“ wird nur mit ${dpi} dpi gedruckt (Warnschwelle ${print.minDpi}).`, el.id);
      if (asset.avoid?.faces.some((f) => faceOnPage(f, asset, el))) add("warn", "blocked", `Auf „${asset.name}“ ist eine gesperrte Person zu sehen.`, el.id);
      for (const f of visibleFaces(asset)) {
        const on = faceOnPage(f, asset, el);
        if (!on) continue;
        if (print.gutter > 0 && overlaps(on, gutterRect(print, side))) { add("warn", "face-gutter", `Ein Gesicht${f.name ? ` (${f.name})` : ""} liegt im Falz.`, el.id); break; }
        const sheet = el.across === "no" ? trim : side === "left" ? { ...trim, w: pitch(print) + trim.w } : { ...trim, x: -pitch(print), w: pitch(print) + trim.w };
        if (!contains(sheet, on)) { add("warn", "face-trim", `Ein Gesicht${f.name ? ` (${f.name})` : ""} wird angeschnitten.`, el.id); break; }
      }
      checkBleed("Ein Foto");
    }
    for (let i = 0; i < photos.length; i++)
      for (let j = i + 1; j < photos.length; j++) {
        const a = bounds(photos[i]);
        const b = bounds(photos[j]);
        // Überlappung und schräg gestreute Fotos im Rahmen sind Gestaltung, ein zu schmaler Spalt ist meist ein Versehen.
        if (loose(photos[i]) || loose(photos[j])) continue;
        if (!overlaps(a, b) && distance(a, b) < print.minGap - 0.05) add("warn", "gap", `Zwei Fotos haben weniger als ${print.minGap} mm Abstand.`, photos[j].id);
      }
  });
  return out;
}
