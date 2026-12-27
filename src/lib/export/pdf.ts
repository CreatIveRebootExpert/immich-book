import "server-only";
import { PDFDocument } from "pdf-lib";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { mmToPt } from "../book/geometry";
import type { ServerFont } from "../fonts/server";
import type { PrintImage } from "./images";
import type { Sheet } from "./sheets";

const ORIGIN = "http://book.invalid";
export const imageHref = (key: string) => `${ORIGIN}/img/${encodeURIComponent(key)}`;
const CHUNK = 6;
/** Chromium rundet Seitengrößen auf Pixel. Mit Übermaß gedruckt lässt sich das Blatt exakt zuschneiden. */
const SPARE = 2;

type Source = { images: Map<string, Pick<PrintImage, "data">>; fonts: ServerFont[]; signal: AbortSignal };

/** Startet Chromium für einen Auftrag. Der Browser hat keinen Netzzugang, alles kommt aus dem Speicher. */
async function withBrowser<T>(o: Source, options: Parameters<Browser["newContext"]>[0], run: (context: BrowserContext) => Promise<T>): Promise<T> {
  let browser: Browser | null = null;
  const stop = () => void browser?.close().catch(() => {});
  try {
    browser = await chromium.launch({ executablePath: /* turbopackIgnore: true */ process.env.CHROMIUM_PATH || undefined, args: ["--font-render-hinting=none"] });
    o.signal.addEventListener("abort", stop);
    o.signal.throwIfAborted();
    const context = await browser.newContext(options);
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url === `${ORIGIN}/`) return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
      const font = o.fonts.find((f) => f.url === url);
      if (font) return route.fulfill({ body: font.data, contentType: "font/woff2", headers: { "access-control-allow-origin": "*" } });
      const img = url.startsWith(`${ORIGIN}/img/`) ? o.images.get(decodeURIComponent(url.slice(ORIGIN.length + 5))) : undefined;
      return img ? route.fulfill({ body: img.data, contentType: "image/jpeg" }) : route.abort();
    });
    return await run(context);
  } finally {
    o.signal.removeEventListener("abort", stop);
    await browser?.close().catch(() => {});
  }
}

/** Öffnet die Bögen in einer Seite und wartet, bis Schriften und Bilder wirklich da sind. */
async function openSheets(context: BrowserContext, sheets: Sheet[], fonts: ServerFont[], css: string) {
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/`);
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>${fonts.map((f) => f.css).join("")}${css}html,body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}div{overflow:hidden;break-after:page}div:last-child{break-after:auto}svg{display:block}.fb-text{white-space:pre;font-variant-ligatures:none;font-synthesis:none}</style>${sheets.map((s, k) => `<div class="s${k}">${s.svg}</div>`).join("")}`,
    { waitUntil: "load" },
  );
  const bad = await page.evaluate(async () => {
    await document.fonts.ready;
    const failed = [...document.fonts].filter((f) => f.status === "error").map((f) => f.family);
    const images = await Promise.all([...document.querySelectorAll("image")].map(async (n) => { const im = new Image(); im.src = n.getAttribute("href")!; return im.decode().then(() => null, () => "Bild"); }));
    return [...failed, ...images.filter(Boolean)];
  });
  if (bad.length) throw new Error(`Schriften oder Bilder ließen sich nicht laden: ${[...new Set(bad)].join(", ")}`);
  return page;
}

/** Zeichnet das Endformat eines Bogens als JPEG, `edge` ist die längere Kante in Pixeln. */
export function renderJpeg(o: Source & { sheet: Sheet; edge: number }): Promise<Buffer> {
  const px = 96 / 25.4;
  const { media, trim } = o.sheet;
  const deviceScaleFactor = o.edge / (Math.max(trim.w, trim.h) * px);
  return withBrowser(o, { deviceScaleFactor, viewport: { width: Math.ceil(media.w * px), height: Math.ceil(media.h * px) } }, async (context) => {
    const page = await openSheets(context, [o.sheet], o.fonts, "");
    return page.screenshot({ type: "jpeg", quality: 82, clip: { x: trim.x * px, y: trim.y * px, width: trim.w * px, height: trim.h * px } });
  });
}

/** Druckt die Bögen als PDF mit exakten Seitenboxen. */
export async function renderPdf(o: Source & { sheets: Sheet[]; title: string; onDone: (n: number) => void }): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  return withBrowser(o, {}, async (context) => {
    // Kleine Päckchen halten den Speicherbedarf auch bei dicken Büchern niedrig.
    for (let i = 0; i < o.sheets.length; i += CHUNK) {
      o.signal.throwIfAborted();
      const part = o.sheets.slice(i, i + CHUNK);
      const css = part.map((s, k) => `@page s${k}{size:${s.media.w + SPARE}mm ${s.media.h + SPARE}mm;margin:0}.s${k}{page:s${k};width:${s.media.w}mm;height:${s.media.h}mm}`).join("");
      const page = await openSheets(context, part, o.fonts, css);
      const doc = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: false }));
      await page.close();
      if (doc.getPageCount() !== part.length) throw new Error(`Unerwartete Seitenzahl beim Rendern: ${doc.getPageCount()} statt ${part.length}.`);
      const copied = await out.copyPages(doc, doc.getPageIndices());
      copied.forEach((p, k) => {
        const s = part[k];
        const H = p.getHeight();
        const box = (r: { x: number; y: number; w: number; h: number }) => [mmToPt(r.x), H - mmToPt(r.y + r.h), mmToPt(r.w), mmToPt(r.h)] as const;
        const sheet = box({ x: 0, y: 0, ...s.media });
        p.setMediaBox(...sheet);
        p.setCropBox(...sheet);
        p.setBleedBox(...box(s.bleed));
        p.setTrimBox(...box(s.trim));
        p.setArtBox(...box(s.trim));
        out.addPage(p);
      });
      o.onDone(Math.min(o.sheets.length, i + CHUNK));
    }
    out.setTitle(o.title);
    out.setProducer("immich-book");
    out.setCreator("immich-book");
    return out.save();
  });
}
