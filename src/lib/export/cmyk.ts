import "server-only";
import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { convertBlackText } from "./black";

/** Wandelt ein RGB-PDF mit Ghostscript in den Farbraum des Druckprofils und trägt es als Ausgabeabsicht ein. */
export async function toCmyk(rgb: Uint8Array, o: { iccFile: string; iccName: string; workDir: string; signal: AbortSignal }): Promise<Uint8Array> {
  const input = path.join(o.workDir, "rgb.pdf");
  const output = path.join(o.workDir, "cmyk.pdf");
  await writeFile(input, await convertBlackText(rgb));
  await new Promise<void>((done, fail) =>
    execFile(/* turbopackIgnore: true */ process.env.GHOSTSCRIPT_PATH || "gs", [
      "-dSAFER", "-dBATCH", "-dNOPAUSE", "-dQUIET", "-dAutoRotatePages=/None", "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.6",
      `--permit-file-read=${o.iccFile}`, "-sProcessColorModel=DeviceCMYK", "-sColorConversionStrategy=CMYK", `-sOutputICCProfile=${o.iccFile}`,
      // Vorhandene CMYK-Werte (schwarzer Text) sollen unverändert durchlaufen.
      `-sDefaultCMYKProfile=${o.iccFile}`, "-dRenderIntent=1", "-dBlackPtComp=1",
      "-dEmbedAllFonts=true", "-dSubsetFonts=true", "-dDownsampleColorImages=false", "-dDownsampleGrayImages=false", "-dAutoFilterColorImages=false", "-dAutoFilterGrayImages=false",
      "-dColorImageFilter=/DCTEncode", "-dGrayImageFilter=/DCTEncode", `-sOutputFile=${output}`,
      "-c", "<< /ColorImageDict << /QFactor 0.15 /Blend 1 /HSamples [1 1 1 1] /VSamples [1 1 1 1] >> >> setdistillerparams", "-f", input,
    ], { signal: o.signal, maxBuffer: 10 * 1024 * 1024, timeout: 15 * 60_000 }, (e, _out, err) => (e ? fail(o.signal.aborted ? o.signal.reason : new Error((e as NodeJS.ErrnoException).code === "ENOENT" ? "Ghostscript ist nicht installiert." : `Ghostscript: ${(err || e.message).slice(0, 400)}`)) : done())),
  );
  // Ghostscript übernimmt die Seitenboxen je nach Version unvollständig, daher werden sie aus dem Original gesetzt.
  const [doc, source, icc] = await Promise.all([readFile(output).then((b) => PDFDocument.load(b, { updateMetadata: false })), PDFDocument.load(rgb), readFile(o.iccFile)]);
  if (doc.getPageCount() !== source.getPageCount()) throw new Error("Bei der CMYK-Wandlung gingen Seiten verloren.");
  doc.getPages().forEach((p, i) => {
    const s = source.getPage(i);
    for (const [get, set] of [["getBleedBox", "setBleedBox"], ["getTrimBox", "setTrimBox"], ["getArtBox", "setArtBox"]] as const) {
      const b = s[get]();
      p[set](b.x, b.y, b.width, b.height);
    }
  });
  const profile = doc.context.register(doc.context.flateStream(icc, { N: 4 }));
  doc.catalog.set(PDFName.of("OutputIntents"), doc.context.obj([{
    Type: "OutputIntent", S: "GTS_PDFX", OutputConditionIdentifier: PDFString.of("Custom"), Info: PDFString.of(o.iccName.replace(/[^\x20-\x7e]/g, "")), DestOutputProfile: profile,
  }]));
  doc.setTitle(source.getTitle() ?? "");
  await Promise.all([rm(input, { force: true }), rm(output, { force: true })]);
  return doc.save();
}
