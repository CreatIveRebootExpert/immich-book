import "server-only";
import { PDFDocument } from "pdf-lib";
import { chromium, type Browser } from "playwright";
import { mmToPt } from "../book/geometry";
import type { ServerFont } from "../fonts/server";
import type { PrintImage } from "./images";
import type { Sheet } from "./sheets";

const ORIGIN = "http://book.invalid";
export const imageHref = (key: string) => `${ORIGIN}/img/${encodeURIComponent(key)}`;
const CHUNK = 6;
/** Chromium rundet Seitengrößen auf Pixel. Mit Übermaß gedruckt lässt sich das Blatt exakt zuschneiden. */
const SPARE = 2;

/** Druckt die Bögen mit Chromium. Der Browser hat keinen Netzzugang, alles kommt aus dem Speicher. */
export async function renderPdf(o: { sheets: Sheet[]; images: Map<string, PrintImage>; fonts: ServerFont[]; title: string; signal: AbortSignal; onDone: (n: number) => void }): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  let browser: Browser | null = null;
  const stop = () => void browser?.close().catch(() => {});
  try {
    browser = await chromium.launch({ executablePath: /* turbopackIgnore: true */ process.env.CHROMIUM_PATH || undefined, args: ["--font-render-hinting=none"] });
    o.signal.addEventListener("abort", stop);
    o.signal.throwIfAborted();
    const context = await browser.newContext({ javaScriptEnabled: true });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url === `${ORIGIN}/`) return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
      const font = o.fonts.find((f) => f.url === url);
      if (font) return route.fulfill({ body: font.data, contentType: "font/woff2", headers: { "access-control-allow-origin": "*" } });
      const img = url.startsWith(`${ORIGIN}/img/`) ? o.images.get(decodeURIComponent(url.slice(ORIGIN.length + 5))) : undefined;
      return img ? route.fulfill({ body: img.data, contentType: "image/jpeg" }) : route.abort();
    });
    // Kleine Päckchen halten den Speicherbedarf auch bei dicken Büchern niedrig.
    for (let i = 0; i < o.sheets.length; i += CHUNK) {
      o.signal.throwIfAborted();
      const part = o.sheets.slice(i, i + CHUNK);
      const css = part.map((s, k) => `@page s${k}{size:${s.media.w + SPARE}mm ${s.media.h + SPARE}mm;margin:0}.s${k}{page:s${k};width:${s.media.w}mm;height:${s.media.h}mm}`).join("");
      const page = await context.newPage();
      await page.goto(`${ORIGIN}/`);
      await page.setContent(
        `<!doctype html><meta charset="utf-8"><style>${o.fonts.map((f) => f.css).join("")}${css}html,body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}div{overflow:hidden;break-after:page}div:last-child{break-after:auto}svg{display:block}.fb-text{white-space:pre;font-variant-ligatures:none;font-synthesis:none}</style>${part.map((s, k) => `<div class="s${k}">${s.svg}</div>`).join("")}`,
        { waitUntil: "load" },
      );
      const bad = await page.evaluate(async () => {
        await document.fonts.ready;
        const failed = [...document.fonts].filter((f) => f.status === "error").map((f) => f.family);
        const images = await Promise.all([...document.querySelectorAll("image")].map(async (n) => { const im = new Image(); im.src = n.getAttribute("href")!; return im.decode().then(() => null, () => "Bild"); }));
        return [...failed, ...images.filter(Boolean)];
      });
      if (bad.length) throw new Error(`Schriften oder Bilder ließen sich nicht laden: ${[...new Set(bad)].join(", ")}`);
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
    return await out.save();
  } finally {
    o.signal.removeEventListener("abort", stop);
    await browser?.close().catch(() => {});
  }
}
