import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { BACKGROUNDS } from "../../src/lib/book/presets";
import { FONTS } from "../../src/lib/fonts/catalog";
import { close, inspect } from "../check-pdf";
import { createBook, difference, exportPdf, FX, gs, KEY, LARGE, login, open, photoEl, photoId, put, raster, shotPage, SMALL, textEl, withAssets } from "./helpers";

const ICC = process.env.TEST_ICC || "/Library/ColorSync/Profiles/ISOcoated_v2_300_eci.icc";
test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
});

test("HDR-Fotos sind in Vorschau und PDF richtig umgerechnet", async ({ browser }) => {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1000 }, baseURL: "http://localhost:3101" })).newPage();
  await login(page);
  const id = await createBook(page, { title: "HDR", pages: 2 });
  const hdr = photoId(45);
  const { photos } = await (await page.request.get(`/api/albums/${SMALL}`)).json();
  await put(page, id, (b) => { for (const p of photos) b.assets[p.id] = p; b.pages[1].elements = [photoEl("h", hdr, [15, 40, 180, 120])]; });
  const res = await page.request.get(`/api/assets/${hdr}/image?size=large`);
  const { data, info } = await sharp(await res.body()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const field = (x: number, y: number) => [...data.subarray((Math.floor((y * info.height) / 4) * info.width + Math.floor((x * info.width) / 6)) * 3).subarray(0, 3)];
  // Immichs Fassung zeigt Weiß als Grau (148) und Rot als 120/87/79
  expect(Math.min(...field(1, 1))).toBeGreaterThan(205);
  expect(field(1, 3)[0]).toBeGreaterThan(field(1, 3)[1] * 2);
  const pdf = await exportPdf(page, id);
  await open(page, id);
  await page.keyboard.press("PageDown");
  await expect(page.locator('[data-page="1"]')).toBeVisible();
  const d = await difference(await shotPage(page, 1), raster(pdf, 2));
  expect(d.mean).toBeLessThan(3);
  expect(d.off).toBeLessThan(0.01);
});

test("M4/M5: Editor und PDF stimmen überein", async ({ browser }) => {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1000 }, baseURL: "http://localhost:3101" })).newPage();
  await login(page);
  const id = await createBook(page, { title: "Vergleich", pages: 8 });
  const { photos } = await (await page.request.get("/api/albums/00000009-0000-4000-8000-000000000001")).json();
  await put(page, id, (b) => {
    for (const p of photos) b.assets[p.id] = p;
    const P = (i: number) => photoId(i);
    b.pages[1].elements = [photoEl("e1", P(0), [10, 10, 90, 60], { effects: { ...FX, blur: 0.5 } }), photoEl("e2", P(1), [110, 10, 80, 100], { effects: { ...FX, outline: 0.8 }, rotation: 12 }), photoEl("e3", P(2), [10, 90, 90, 60], { effects: { ...FX, grayscale: 1, contrast: 0.3 }, radius: 10, border: { width: 2, color: "#aa3300" } }), photoEl("e4", P(3), [10, 160, 90, 40], { effects: { ...FX, outline: 1, outlineOnly: true }, crop: { cx: 0.4, cy: 0.6, zoom: 1.6 } }), photoEl("e5", P(4), [110, 130, 80, 70], { effects: { ...FX, sepia: 0.8, brightness: 0.2, saturation: -0.3 }, opacity: 0.7 })];
    b.pages[2].elements = FONTS.slice(0, 12).map((f, i) => textEl(`f${i}`, `${f.family}: Größe Übermaß Straße`, [15, 8 + i * 16, 180, 15], { font: f.family, sizePt: 20, align: (["left", "center", "right"] as const)[i % 3] }));
    b.pages[3].elements = [...FONTS.slice(12).map((f, i) => textEl(`g${i}`, `${f.family}: Äpfel, Öl, süß`, [15, 8 + i * 14, 180, 13], { font: f.family, sizePt: 18 })), textEl("u", "Ein längerer Absatz mit Umbruch: Fünf Boxkämpfer jagen Viktor quer über den großen Sylter Deich, während die Möwen schweigen.", [20, 140, 90, 60], { font: "Inter", bold: true, rotation: -8, letterSpacing: 0.05, sizePt: 13 })];
    b.pages[3].background = { type: "gradient", from: "#fde7dc", to: "#5b7fa6", angle: 45 };
    b.pages[4].background = { type: "photo", assetId: P(5), blur: 0.5, tint: "#ffffff", tintOpacity: 0.35 };
    b.pages[5].background = BACKGROUNDS.find((x) => x.value.type === "pattern")!.value;
    b.pages[6].background = BACKGROUNDS.filter((x) => x.value.type === "pattern").at(-1)!.value;
  });
  const pdf = await exportPdf(page, id);
  await open(page, id);
  const result: string[] = [];
  for (let i = 1; i <= 6; i++) {
    if (i % 2) await page.keyboard.press("PageDown");
    await expect(page.locator(`[data-page="${i}"]`)).toBeVisible();
    const [a, b] = [await shotPage(page, i), raster(pdf, i + 1)];
    writeFileSync(`data/e2e/vergleich-${i + 1}-editor.png`, a);
    writeFileSync(`data/e2e/vergleich-${i + 1}-pdf.png`, b);
    const d = await difference(a, b);
    result.push(`Seite ${i + 1}: mittlere Abweichung ${d.mean.toFixed(2)}, stark abweichend ${(d.off * 100).toFixed(2)} %, Versatz ${d.shifts.join(" ")}`);
    expect.soft(d.mean, `Seite ${i + 1}`).toBeLessThan(3);
    expect.soft(d.off, `Seite ${i + 1}`).toBeLessThan(0.01);
    if (i === 2) {
      // Gegenprobe: 1 mm Versatz muss auffallen, sonst wäre die Grenze wertlos.
      const { width, height } = await sharp(b).metadata();
      const step = Math.round(width! / 210);
      const moved = await sharp(await sharp(b).extract({ left: 0, top: 0, width: width! - step, height: height! }).toBuffer()).extend({ left: step, background: "#fff" }).png().toBuffer();
      const wrong = await difference(a, moved);
      result.push(`Gegenprobe 1 mm: mittlere Abweichung ${wrong.mean.toFixed(2)}, stark abweichend ${(wrong.off * 100).toFixed(2)} %`);
      expect(wrong.mean > 3 && wrong.off > 0.01).toBe(true);
    }
  }
  console.log(result.join("\n"));
  const info = await inspect(pdf);
  expect(info.pages).toHaveLength(8);
  for (const p of info.pages) expect(close(p.trim.w, 210) && close(p.trim.h, 210) && close(p.bleed.w, 216) && close(p.trim.x - p.bleed.x, 3) && close(p.trim.y - p.bleed.y, 3) && close(p.media.w, 216)).toBe(true);
  expect(Object.keys(info.fonts).length).toBeGreaterThanOrEqual(15);
  expect(Object.values(info.fonts).every(Boolean)).toBe(true);
});

test("M5: CMYK ohne RGB-Objekte, mit Profil und reinem Schwarz, Doppelseiten mit Marken", async ({ page }) => {
  test.skip(!existsSync(ICC), "Kein CMYK-Profil auf diesem Rechner");
  const up = await page.request.post("/api/icc", { multipart: { file: { name: "p.icc", mimeType: "application/octet-stream", buffer: readFileSync(ICC) } }, headers: { origin: "http://localhost:3101" } });
  expect(up.status(), await up.text()).toBe(200);
  const profile = await up.json();
  const id = await createBook(page, { title: "Vierfarbig" });
  const { photos } = await (await page.request.get("/api/albums/00000009-0000-4000-8000-000000000001")).json();
  await put(page, id, (b) => {
    for (const p of photos) b.assets[p.id] = p;
    b.print.colorMode = "cmyk";
    b.print.iccProfileId = profile.id;
    b.pages[0].elements = [textEl("t", "HHHHH Schwarz", [20, 20, 160, 40], { sizePt: 60, font: "Inter" }), textEl("c", "Farbig", [20, 80, 160, 20], { color: "#c03020" })];
    b.pages[1].elements = [photoEl("x", photoId(0), [0, 0, 210, 140], { opacity: 0.6 }), textEl("h", "Halb", [20, 150, 100, 30], { opacity: 0.5 })];
    b.pages[2].background = { type: "gradient", from: "#ff0000", to: "#0000ff", angle: 90 };
    b.pages[3].background = BACKGROUNDS.find((x) => x.value.type === "pattern")!.value;
    b.pages[4].background = { type: "photo", assetId: photoId(5), blur: 0.5, tint: "#ffffff", tintOpacity: 0.35 };
  });
  const pdf = await exportPdf(page, id);
  const info = await inspect(pdf);
  console.log(JSON.stringify({ farbraeume: info.spaces, operatoren: info.operators, schriften: info.fonts, profil: info.intent }));
  expect(Object.keys(info.spaces).filter((s) => /RGB|ICC3|Lab/.test(s))).toEqual([]);
  expect(Object.keys(info.operators).filter((o) => /rg/i.test(o))).toEqual([]);
  expect(info.intent).toContain("Coated");
  expect(Object.values(info.fonts).every(Boolean)).toBe(true);
  for (const p of info.pages) expect(close(p.trim.w, 210) && close(p.bleed.w, 216) && close(p.trim.x - p.bleed.x, 3) && close(p.trim.y - p.bleed.y, 3)).toBe(true);
  // Farbauszüge auf Seite 1 messen: PAM mit vier Kanälen
  const pam = gs(pdf, ["-sDEVICE=pamcmyk32", "-r72"], "pam");
  const head = pam.indexOf("ENDHDR\n") + 7;
  const width = Number(/WIDTH (\d+)/.exec(pam.toString("latin1", 0, head))![1]);
  let black = 0, dirty = 0;
  const px = (mm: number) => Math.round(((mm + 3) / 25.4) * 72);
  for (let y = px(20); y < px(60); y++) for (let x = px(20); x < px(180); x++) { const o = head + (y * width + x) * 4; if (pam[o + 3] > 40) black++; if (pam[o] + pam[o + 1] + pam[o + 2] > 6) dirty++; }
  expect(black).toBeGreaterThan(500);
  expect(dirty).toBe(0);
  const spreads = await inspect(await exportPdf(page, id, { layout: "spreads", marks: true }));
  console.log("Doppelseiten:", JSON.stringify(spreads.pages.map((p) => Math.round(p.trim.w))));
  expect(spreads.pages.map((p) => Math.round(p.trim.w))).toEqual([210, 420, 420, 210]);
  expect(spreads.pages.every((p) => p.trim.x > 8 && close(p.trim.x - p.bleed.x, 3))).toBe(true);
});

test("M5: 60 Seiten mit Fortschritt, Abbruch und Prüfung", async ({ page }) => {
  test.setTimeout(180_000);
  const id = await createBook(page, { title: "Sechzig", pages: 60, album: LARGE });
  await open(page, id);
  await page.getByRole("button", { name: "Anordnen" }).click();
  await page.getByRole("button", { name: "Ganzes Buch anordnen" }).click();
  await page.getByRole("button", { name: "Übernehmen", exact: true }).click({ timeout: 60_000 });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const start = page.getByRole("button", { name: "Export starten" });
  await start.click();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.locator("[data-status=CANCELLED]")).toBeVisible();
  await start.click();
  const seen = new Set<number>();
  const t = Date.now();
  await expect.poll(async () => { const v = await page.locator("progress").getAttribute("value", { timeout: 500 }).catch(() => null); if (v) seen.add(Number(v)); return page.locator("[data-status=DONE]").count(); }, { timeout: 150_000, intervals: [400] }).toBe(1);
  console.log(`60 Seiten in ${((Date.now() - t) / 1000).toFixed(0)} s, ${seen.size} Fortschrittswerte`);
  expect(seen.size).toBeGreaterThan(3);
});

test("M5: Druckprüfung meldet alle vorgesehenen Fälle", async ({ page }) => {
  const id = await createBook(page, { title: "Prüfung" });
  await put(page, id, (b) => {
    b.pages[1].elements = [photoEl("leer", photoId(0), [20, 20, 40, 40], { assetId: null }), textEl("rand", "Zu nah █ am Rand", [2, 100, 60, 10]), photoEl("fehlt", photoId(999), [70, 20, 40, 40])];
  });
  await page.request.get(`/api/projects/${id}`).then(async (r) => {
    const { revision, book } = await r.json();
    await withAssets(page, book);
    const face = book.assets[photoId(5)];
    face.faces = [{ x: 0.2, y: 0.32, w: 0.2, h: 0.2, name: "Ada" }];
    book.pages[2].elements = [photoEl("falz", photoId(5), [0, 0, 60, 80], { crop: { cx: 0.5, cy: 0.5, zoom: 1 } }), photoEl("dpi", photoId(7), [70, 100, 130, 100])];
    book.pages[2].elements[0].x = -14;
    expect((await page.request.put(`/api/projects/${id}`, { data: { revision, book } })).status()).toBe(200);
  });
  await open(page, id);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByTestId("issues").locator("li").first()).toBeVisible();
  const list = await page.getByTestId("issues").locator("button").evaluateAll((n) => n.map((b) => `${(b as HTMLElement).dataset.code}: ${b.textContent}`));
  console.log(list.join("\n"));
  for (const word of [/dpi/, /Sicherheit|Rand/, /Falz/, /leer/i, /Foto fehlt/, /fehlen Zeichen: █/]) expect(list.some((l) => word.test(l)), String(word)).toBe(true);
});

test("M4: eigene Schrift hochladen, verwenden und einbetten; andere Dateien werden abgelehnt", async ({ page }) => {
  const send = (name: string, buffer: Buffer) => page.request.post("/api/fonts", { multipart: { file: { name, mimeType: "font/ttf", buffer } } });
  expect((await send("x.ttf", Buffer.from("keine Schrift, nur Text"))).status()).toBe(400);
  const ttf = ["/System/Library/Fonts/Supplemental/Georgia.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"].find((f) => existsSync(f));
  test.skip(!ttf, "Keine TTF-Datei auf diesem Rechner");
  const up = await send("meine.ttf", readFileSync(ttf!));
  expect(up.status(), await up.text()).toBe(200);
  const { family } = await up.json();
  const id = await createBook(page, { title: "Eigene Schrift" });
  await put(page, id, (b) => { b.pages[1].elements = [textEl("t", "Größe Übermaß Straße", [20, 20, 160, 20], { font: family })]; });
  await page.goto("/settings");
  await expect(page.getByText(family).first()).toBeVisible();
  const info = await inspect(await exportPdf(page, id));
  expect(Object.keys(info.fonts).some((f) => /Georgia|DejaVu/.test(f))).toBe(true);
});
