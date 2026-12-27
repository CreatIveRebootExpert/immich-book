import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";
import type { Book, Element, Page as BookPage, PrintSettings } from "../../src/lib/book/types";

export const SMALL = "00000009-0000-4000-8000-000000000001";
export const LARGE = "00000009-0000-4000-8000-000000000002";
export const photoId = (i: number, album = 1) => `${String(album).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
export const KEY = "mock-key-full";
export const CLAUDE_KEY = "mock-claude-key";
type Account = { username: string; password: string };
export const accounts = JSON.parse(readFileSync(path.resolve("tests/check-accounts.json"), "utf8")) as Record<"admin" | "second", Account>;

export async function login(page: Page, who: "admin" | "second" = "admin") {
  await page.goto("/login");
  if (page.url().endsWith("/setup")) await page.goto("/setup");
  await page.getByLabel("Benutzername").fill(accounts[who].username);
  await page.getByLabel(/Passwort/).fill(accounts[who].password);
  await page.getByRole("button", { name: /Anmelden|Konto anlegen/ }).click();
  await expect(page.getByRole("heading", { name: "Meine Bücher" })).toBeVisible();
}
/** Sammelt unerwartete Konsolenfehler und fehlgeschlagene Anfragen. */
export function watch(page: Page, allow: RegExp = /$^/) {
  const bad: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && !allow.test(m.text())) bad.push(m.text()); });
  page.on("pageerror", (e) => bad.push(String(e)));
  page.on("response", (r) => { if (r.status() >= 400 && !allow.test(`${r.status()} ${r.url()}`)) bad.push(`${r.status()} ${r.url()}`); });
  return bad;
}
export const PRINT: PrintSettings = { width: 210, height: 210, bleed: 3, safe: 8, gutter: 12, minGap: 4, targetDpi: 300, minDpi: 180, pageMultiple: 2, colorMode: "srgb", iccProfileId: null };
export async function createBook(page: Page, o: { title: string; pages?: number; album?: string }) {
  const r = await page.request.post("/api/projects", { data: { title: o.title, albumId: o.album ?? SMALL, pageCount: o.pages ?? 6, print: PRINT } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).id as string;
}
export const load = async (page: Page, id: string) => (await (await page.request.get(`/api/projects/${id}`)).json()) as { revision: number; book: Book };
export async function put(page: Page, id: string, edit: (b: Book) => void) {
  const { revision, book } = await load(page, id);
  edit(book);
  const r = await page.request.put(`/api/projects/${id}`, { data: { revision, book } });
  expect(r.status(), await r.text()).toBe(200);
  return book;
}
export const saved = (page: Page) => expect(page.getByTestId("save")).toHaveText("Gespeichert");
export async function open(page: Page, id: string) {
  await page.goto(`/projects/${id}`);
  await expect(page.getByTestId("photo-count")).toBeVisible();
}
export const FX = { blur: 0, sharpen: 0, outline: 0, outlineOnly: false, grayscale: 0, sepia: 0, brightness: 0, contrast: 0, saturation: 0 };
export const photoEl = (id: string, assetId: string, r: [number, number, number, number], extra: object = {}): Element =>
  ({ id, type: "photo", x: r[0], y: r[1], w: r[2], h: r[3], rotation: 0, opacity: 1, assetId, crop: { cx: 0.5, cy: 0.5, zoom: 1 }, effects: FX, radius: 0, border: { width: 0, color: "#ffffff" }, ...extra }) as Element;
export const textEl = (id: string, text: string, r: [number, number, number, number], extra: object = {}): Element =>
  ({ id, type: "text", x: r[0], y: r[1], w: r[2], h: r[3], rotation: 0, opacity: 1, text, font: "Lora", bold: false, italic: false, sizePt: 18, color: "#000000", align: "left", valign: "top", lineHeight: 1.3, letterSpacing: 0, ...extra }) as Element;
export const pageWith = (p: BookPage, elements: Element[], background?: BookPage["background"]) => { p.elements = elements; if (background) p.background = background; };

/** Holt Bilddaten der verwendeten Fotos ins Buch, so wie es der Editor beim Einfügen tut. */
export async function withAssets(page: Page, book: Book, album = SMALL) {
  const { photos } = await (await page.request.get(`/api/albums/${album}`)).json();
  for (const p of photos) book.assets[p.id] = p;
}
export async function exportPdf(page: Page, id: string, options = { layout: "pages", marks: false }): Promise<Buffer> {
  const r = await page.request.post(`/api/projects/${id}/exports`, { data: options });
  expect(r.status(), await r.text()).toBe(202);
  const job = (await r.json()).id;
  const state = async () => (await (await page.request.get(`/api/projects/${id}/exports`)).json()).jobs.find((j: { id: string }) => j.id === job);
  await expect.poll(async () => (await state()).status, { timeout: 80_000, intervals: [300] }).toMatch(/DONE|FAILED/);
  const done = await state();
  expect(done.status, done.message).toBe("DONE");
  return (await page.request.get(`/api/projects/${id}/exports/${job}/file`)).body();
}
export function gs(pdf: Buffer, args: string[], ext: string, page = 1): Buffer {
  const dir = mkdtempSync(path.join(tmpdir(), "fb-"));
  const out = path.join(dir, `out.${ext}`);
  execFileSync(process.env.GHOSTSCRIPT_PATH || "gs", ["-q", "-dNOPAUSE", "-dBATCH", "-dSAFER", `-dFirstPage=${page}`, `-dLastPage=${page}`, ...args, `-sOutputFile=${out}`, "-"], { input: pdf, maxBuffer: 1e8 });
  return readFileSync(out);
}
export const raster = (pdf: Buffer, page: number, dpi = 150) => gs(pdf, ["-sDEVICE=png16m", `-r${dpi}`, "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4", "-dUseTrimBox"], "png", page);
/**
 * Mittlere Abweichung je Kanal (0 bis 255). Chrome rastet Grundlinien am Bildschirm auf ganze Pixel, im PDF nicht.
 * Deshalb wird jeder Streifen von 1/20 Seitenhöhe für sich ausgerichtet, höchstens um 2 Bildpunkte (0,45 mm);
 * größere Verschiebungen und jeder andere Umbruch zählen voll. Die Seitenlinie am Rand bleibt außen vor.
 */
export async function difference(a: Buffer, b: Buffer) {
  const S = 940, M = 10, H = 46;
  const px = (x: Buffer) => sharp(x).flatten({ background: "#fff" }).resize(S, S, { fit: "fill" }).blur(1).removeAlpha().raw().toBuffer();
  const [p, q] = await Promise.all([px(a), px(b)]);
  let mean = 0, off = 0, strips = 0;
  const shifts: string[] = [];
  for (let top = M; top + H <= S - M; top += H, strips++) {
    let best = { mean: Infinity, off: 1, at: "" };
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      let sum = 0, far = 0, n = 0;
      for (let y = top; y < top + H; y++) for (let x = M * 3; x < (S - M) * 3; x++) {
        const d = Math.abs(p[y * S * 3 + x] - q[(y + dy) * S * 3 + x + dx * 3]);
        sum += d; n++; if (d > 48) far++;
      }
      if (sum / n < best.mean) best = { mean: sum / n, off: far / n, at: `${dx}/${dy}` };
    }
    mean += best.mean; off += best.off; if (best.mean > 0.3) shifts.push(best.at);
  }
  return { mean: mean / strips, off: off / strips, shifts };
}
/** Bildschirmfoto der beschnittenen Seite ohne Hilfslinien und Auswahl */
export async function shotPage(page: Page, index: number) {
  await page.getByRole("button", { name: "Linien" }).click();
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.querySelectorAll("[data-page] image")].map(async (n) => { const i = new Image(); i.src = n.getAttribute("href")!; await i.decode(); })); });
  await page.waitForTimeout(300);
  // Seitenlage aus der Transformationsmatrix, auf 1/8 Pixel genau ausgeschnitten: Ein gerundeter Ausschnitt verzerrt den Vergleich.
  const r = await page.locator(`[data-page="${index}"] rect[data-guide=trim]`).evaluate((n) => {
    const rect = n as SVGRectElement, m = rect.getScreenCTM()!;
    return { x: m.e + rect.x.baseVal.value * m.a, y: m.f + rect.y.baseVal.value * m.d, w: rect.width.baseVal.value * m.a, h: rect.height.baseVal.value * m.d, ratio: devicePixelRatio };
  });
  const full = await page.screenshot();
  const [x, y, w, h] = [r.x, r.y, r.w, r.h].map((v) => v * r.ratio);
  const area = { left: Math.floor(x), top: Math.floor(y), width: Math.ceil(x + w) - Math.floor(x), height: Math.ceil(y + h) - Math.floor(y) };
  const big = await sharp(full).extract(area).resize(area.width * 4, area.height * 4, { fit: "fill" }).png().toBuffer();
  const png = await sharp(big).extract({ left: Math.round((x - area.left) * 4), top: Math.round((y - area.top) * 4), width: Math.floor(w * 4), height: Math.floor(h * 4) }).png().toBuffer();
  await page.getByRole("button", { name: "Linien" }).click();
  return png;
}
