import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from "pdf-lib";

/** Zerlegt einen Inhaltsstrom in Tokens; Zeichenketten bleiben als Ganzes erhalten. */
function* tokens(s: string): Generator<string> {
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const start = i;
    if (/[\s\0]/.test(c)) { while (i < s.length && /[\s\0]/.test(s[i])) i++; yield s.slice(start, i); continue; }
    if (c === "(") {
      let depth = 0;
      do { if (s[i] === "\\") i++; else if (s[i] === "(") depth++; else if (s[i] === ")") depth--; i++; } while (depth > 0 && i < s.length);
    } else if (c === "<" && s[i + 1] !== "<") { while (i < s.length && s[i] !== ">") i++; i++; }
    else if (c === "%") { while (i < s.length && s[i] !== "\n") i++; }
    else if (s.startsWith("<<", i) || s.startsWith(">>", i)) i += 2;
    else if ("[]{}".includes(c)) i++;
    else { i++; while (i < s.length && !/[\s\0()<>[\]{}/%]/.test(s[i])) i++; }
    yield s.slice(start, i);
  }
}

/** Schwarzer RGB-Text wird zu reinem K, damit im Vierfarbdruck keine Farbsäume entstehen. */
export function blackTextToK(content: string): string {
  let out = "";
  let args: string[] = [];
  let black = true; // Vorgabe laut PDF: DeviceGray 0
  const stack: boolean[] = [];
  for (const t of tokens(content)) {
    if (/^\s+$/.test(t)) { out += t; continue; }
    // Eingebettete Bilder enthalten Binärdaten; Chromium erzeugt keine, daher unverändert lassen.
    if (t === "BI") return content;
    const operand = /^[-+.\d(<[\]/{}]/.test(t) || t === ">>" || t === "true" || t === "false" || t === "null";
    if (operand) { args.push(t); out += t; continue; }
    if (t === "rg" || t === "g" || t === "k") black = t !== "k" && args.every((a) => Number(a) === 0);
    else if (t === "scn" || t === "sc") black = args.length === 3 && args.every((a) => Number(a) === 0);
    else if (t === "cs") black = false;
    else if (t === "q") stack.push(black);
    else if (t === "Q") black = stack.pop() ?? false;
    out += t;
    if (t === "BT" && black) out += " 0 0 0 1 k";
    if (t === "ET" && black) out += " 0 0 0 rg";
    args = [];
  }
  return out;
}

export async function convertBlackText(pdf: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const seen = new Set<unknown>();
  const convert = (stream: PDFRawStream, dict = stream.dict) => {
    const text = Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    const next = blackTextToK(text);
    if (next === text) return null;
    return doc.context.flateStream(Buffer.from(next, "latin1"), Object.fromEntries(dict.entries().filter(([k]) => !["Length", "Filter", "DecodeParms"].includes(k.decodeText())).map(([k, v]) => [k.decodeText(), v])));
  };
  const forms = (resources: PDFDict | undefined) => {
    const x = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
    if (!x) return;
    for (const [, ref] of x.entries()) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      const s = doc.context.lookup(ref);
      if (!(s instanceof PDFRawStream) || s.dict.lookupMaybe(PDFName.of("Subtype"), PDFName) !== PDFName.of("Form")) continue;
      forms(s.dict.lookupMaybe(PDFName.of("Resources"), PDFDict));
      const next = convert(s);
      if (next) doc.context.assign(ref as never, next);
    }
  };
  for (const page of doc.getPages()) {
    forms(page.node.Resources());
    const c = page.node.Contents();
    const parts = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    if (!parts.every((p) => p instanceof PDFRawStream)) continue;
    const joined = parts.map((p) => Buffer.from(decodePDFRawStream(p as PDFRawStream).decode()).toString("latin1")).join("\n");
    const stream: PDFStream = doc.context.flateStream(Buffer.from(blackTextToK(joined), "latin1"));
    page.node.set(PDFName.of("Contents"), doc.context.register(stream));
  }
  return doc.save();
}
