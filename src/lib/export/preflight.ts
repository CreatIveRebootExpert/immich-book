import { bleedRect, bounds, contains, distance, effectiveDpi, faceOnPage, gutterRect, overlaps, pageSide, safeRect } from "../book/geometry";
import type { Book, PhotoElement } from "../book/types";
import { layoutText, type GetMetrics } from "../render/text";

export type Issue = { level: "error" | "warn"; code: string; page: number | null; elementId?: string; message: string };

/** Prüft das Buch gegen seine Druckvorgaben. Fehler sperren den Export nicht, müssen aber bestätigt werden. */
export function preflight(book: Book, metrics: GetMetrics): Issue[] {
  const { print } = book;
  const out: Issue[] = [];
  const trim = { x: 0, y: 0, w: print.width, h: print.height };
  if (book.pages.length % print.pageMultiple) out.push({ level: "error", code: "page-count", page: null, message: `Die Seitenzahl ${book.pages.length} ist kein Vielfaches von ${print.pageMultiple}.` });
  if (print.colorMode === "cmyk" && !print.iccProfileId) out.push({ level: "error", code: "no-profile", page: null, message: "Für CMYK ist kein Farbprofil gewählt." });

  book.pages.forEach((page, index) => {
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
      if (el.type === "text") {
        if (!el.text.trim()) add("warn", "empty-text", "Ein Textfeld ist leer.", el.id);
        else {
          const face = metrics(el.font, el.bold, el.italic);
          if (!face) add("error", "font", `Die Schrift „${el.font}“ ist nicht verfügbar.`, el.id);
          else if (layoutText(el, face).overflow) add("error", "overflow", "Ein Text passt nicht in seinen Rahmen.", el.id);
          const missing = face?.missing?.(el.text) ?? [];
          if (missing.length) add("error", "glyph", `Der Schrift „${el.font}“ fehlen Zeichen: ${missing.slice(0, 8).join(" ")}`, el.id);
          if (!contains(safeRect(print, side), b)) add("error", "text-safe", "Ein Text ragt in den Sicherheitsabstand oder die Falzzone.", el.id);
        }
        continue;
      }
      if (!el.assetId) { add("error", "empty-frame", "Ein Fotorahmen ist leer.", el.id); continue; }
      const asset = book.assets[el.assetId];
      if (!asset) { add("error", "missing", "Ein Foto fehlt.", el.id); continue; }
      photos.push(el);
      const dpi = Math.round(effectiveDpi(asset, el));
      if (dpi < print.minDpi) add(dpi < print.minDpi * 0.6 ? "error" : "warn", "dpi", `„${asset.name}“ wird nur mit ${dpi} dpi gedruckt (Warnschwelle ${print.minDpi}).`, el.id);
      for (const f of asset.faces ?? []) {
        const on = faceOnPage(f, asset, el);
        if (!on) continue;
        if (print.gutter > 0 && overlaps(on, gutterRect(print, side))) { add("warn", "face-gutter", `Ein Gesicht${f.name ? ` (${f.name})` : ""} liegt im Falz.`, el.id); break; }
        if (!contains(trim, on)) { add("warn", "face-trim", `Ein Gesicht${f.name ? ` (${f.name})` : ""} wird angeschnitten.`, el.id); break; }
      }
      // Wer bis an die Schnittkante reicht, muss den Beschnitt ganz füllen, sonst blitzt Papier auf.
      if (!el.rotation && print.bleed > 0) {
        const full = bleedRect(print);
        const near = 0.5;
        const short = (edge: number, cut: number, outer: number) => (outer < cut ? edge <= cut + near && edge > outer + 0.05 : edge >= cut - near && edge < outer - 0.05);
        if (short(b.x, 0, full.x) || short(b.y, 0, full.y) || short(b.x + b.w, print.width, print.width + print.bleed) || short(b.y + b.h, print.height, print.height + print.bleed))
          add("warn", "bleed", "Ein Foto reicht bis zur Schnittkante, füllt aber den Beschnitt nicht.", el.id);
      }
    }
    for (let i = 0; i < photos.length; i++)
      for (let j = i + 1; j < photos.length; j++) {
        const a = bounds(photos[i]);
        const b = bounds(photos[j]);
        // Überlappung ist Gestaltung, ein zu schmaler Spalt meist ein Versehen.
        if (!overlaps(a, b) && distance(a, b) < print.minGap - 0.05) add("warn", "gap", `Zwei Fotos haben weniger als ${print.minGap} mm Abstand.`, photos[j].id);
      }
  });
  return out;
}
