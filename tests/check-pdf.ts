/** Prüft ein exportiertes PDF: npx tsx tests/check-pdf.ts datei.pdf [breite hoehe beschnitt] */
import { readFileSync } from "node:fs";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, type PDFObject } from "pdf-lib";

const PT = 72 / 25.4;
export async function inspect(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const mm = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x / PT, y: b.y / PT, w: b.width / PT, h: b.height / PT });
  const pages = doc.getPages().map((p) => ({ media: mm(p.getMediaBox()), trim: mm(p.getTrimBox()), bleed: mm(p.getBleedBox()) }));
  const spaces = new Map<string, number>();
  const fonts = new Map<string, boolean>();
  const operators = new Map<string, number>();
  const see = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const space = (o: PDFObject | undefined): string => {
    const v = o && doc.context.lookup(o);
    if (v instanceof PDFName) return v.decodeText();
    if (v instanceof PDFArray) {
      const kind = space(v.get(0));
      if (kind === "ICCBased") return `ICC${(doc.context.lookup(v.get(1)) as PDFRawStream).dict.get(PDFName.of("N"))}`;
      if (["Pattern", "Indexed"].includes(kind) && v.size() > 1) return `${kind}:${space(v.get(1))}`;
      if (kind === "Separation" || kind === "DeviceN") return `${kind}:${space(v.get(2))}`;
      return kind;
    }
    return "?";
  };
  const content = new Set<PDFRawStream>();
  for (const p of doc.getPages()) { const c = p.node.Contents(); for (const x of c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c]) if (x instanceof PDFRawStream) content.add(x); }
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFDict ? o : o instanceof PDFRawStream ? o.dict : null;
    if (!d) continue;
    const type = d.lookupMaybe(PDFName.of("Type"), PDFName)?.decodeText();
    const sub = d.get(PDFName.of("Subtype")) instanceof PDFName ? (d.get(PDFName.of("Subtype")) as PDFName).decodeText() : "";
    if (type === "FontDescriptor") fonts.set(d.lookup(PDFName.of("FontName"), PDFName).decodeText(), ["FontFile", "FontFile2", "FontFile3"].some((k) => d.has(PDFName.of(k))));
    if (sub === "Image") see(spaces, `Bild ${space(d.get(PDFName.of("ColorSpace")))}`);
    if (d.has(PDFName.of("ShadingType"))) see(spaces, `Verlauf ${space(d.get(PDFName.of("ColorSpace")))}`);
    if (d.lookupMaybe(PDFName.of("S"), PDFName)?.decodeText() === "Transparency" && d.has(PDFName.of("CS"))) see(spaces, `Gruppe ${space(d.get(PDFName.of("CS")))}`);
    const cs = d.get(PDFName.of("ColorSpace"));
    const res = cs && doc.context.lookup(cs);
    if (res instanceof PDFDict) for (const [k, v] of res.entries()) see(spaces, `Ressource ${k.decodeText()} ${space(v)}`);
    if (o instanceof PDFRawStream && (content.has(o) || sub === "Form" || d.has(PDFName.of("PatternType")))) {
      const s = Buffer.from(decodePDFRawStream(o).decode()).toString("latin1").replace(/\((?:\\.|[^\\)])*\)/g, "()");
      for (const m of s.matchAll(/(?:^|\s)(rg|RG|g|G|k|K)(?=\s|$)/g)) see(operators, m[1]);
    }
  }
  const intents = doc.catalog.lookupMaybe(PDFName.of("OutputIntents"), PDFArray);
  const intent = intents?.lookup(0, PDFDict);
  return { pages, spaces: Object.fromEntries(spaces), fonts: Object.fromEntries(fonts), operators: Object.fromEntries(operators), intent: intent?.get(PDFName.of("Info"))?.toString() ?? null };
}
export const close = (a: number, b: number) => Math.abs(a - b) <= 0.1;

if (process.argv[1]?.endsWith("check-pdf.ts")) {
  const [file, w, h, b] = process.argv.slice(2);
  void inspect(readFileSync(file)).then((r) => {
    const bad = w ? r.pages.filter((p) => !close(p.trim.w, +w) || !close(p.trim.h, +h) || !close(p.bleed.w, +w + 2 * +b) || !close(p.trim.x - p.bleed.x, +b) || !close(p.trim.y - p.bleed.y, +b)) : [];
    console.log(JSON.stringify({ ...r, pages: undefined, seiten: r.pages.length, ersteSeite: r.pages[0], abweichendeBoxen: bad.length }, null, 1));
  });
}
