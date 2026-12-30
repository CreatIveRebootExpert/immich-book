import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { STYLES } from "../../src/lib/design/styles";
import { inspect } from "../check-pdf";
import { connect } from "../mcp-client";
import { createBook, difference, exportPdf, load, login, open, photoEl, photoId, put, raster, saved, shotPage, textEl, watch, withAssets } from "./helpers";

const ICC = process.env.TEST_ICC || "/Library/ColorSync/Profiles/ISOcoated_v2_300_eci.icc";
const BASE = "http://localhost:3101";
const ISLAND = STYLES.find((s) => s.value.id === "inselzeit")!.value;
test.beforeEach(async ({ page }) => {
  await login(page);
});

test("M9: Buchstil, Gestaltung, Ornament, Form, Sofortbild und eigene Grafik im Editor", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Gestaltet" });
  await page.request.get(`/api/projects/${id}`).then(async (r) => {
    const { revision, book } = await r.json();
    await withAssets(page, book);
    book.pages[1].elements = [textEl("t", "Ankommen", [20, 20, 120, 20], { sizePt: 30 })];
    book.pages[2].elements = [photoEl("a", photoId(0), [20, 20, 90, 60]), photoEl("b", photoId(1), [20, 90, 60, 80])];
    expect((await page.request.put(`/api/projects/${id}`, { data: { revision, book } })).status()).toBe(200);
  });
  await open(page, id);
  await page.keyboard.press("PageDown");
  await page.getByRole("tab", { name: "Gestaltung", exact: true }).click();
  await page.getByRole("button", { name: "Buchstil Inselzeit" }).click();
  await expect(page.getByRole("button", { name: "Buchstil Inselzeit" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Vorlagen", exact: true }).click();
  await page.getByRole("button", { name: "Auftakt als Doppelseite" }).click();
  await expect(page.locator('[data-page="1"]').getByText("Ankommen")).toBeVisible();
  await saved(page);
  let { book } = await load(page, id);
  expect(book.style.id).toBe("inselzeit");
  expect(book.pages[1].background).toEqual({ type: "color", color: ISLAND.colors.paper });
  expect(book.pages[1].elements.some((e) => e.type === "ornament" && e.across === "below")).toBe(true);
  expect(book.pages[2].elements.filter((e) => e.type === "photo").map((e) => e.type === "photo" && e.assetId)).toEqual([photoId(0), photoId(1)]);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.locator('[data-page="1"]').getByText("Ankommen")).toBeVisible();
  await saved(page);
  expect((await load(page, id)).book.pages[1].elements).toHaveLength(1);
  await page.getByRole("button", { name: "Wiederholen" }).click();

  await page.getByRole("tab", { name: "Gestaltung", exact: true }).click();
  await page.getByRole("button", { name: "Ornament Kompass" }).click();
  await page.getByLabel("Gespiegelt").check();
  await page.getByLabel("Über den Falz").selectOption("above");
  await page.getByRole("button", { name: "Linie", exact: true }).click();
  await page.getByLabel("Gestrichelt").check();
  await page.getByLabel("SVG-Datei wählen").setInputFiles({ name: "Welle.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg viewBox="0 0 40 20"><script>alert(1)</script><path d="M0 10Q10 0 20 10T40 10V20H0z"/></svg>') });
  await expect(page.getByText("Welle", { exact: true })).toBeVisible();
  await page.getByLabel("SVG-Datei wählen").setInputFiles({ name: "x.svg", mimeType: "image/svg+xml", buffer: Buffer.from("kein svg") });
  await expect(page.getByText("Das ist keine SVG-Datei.")).toBeVisible();
  await saved(page);
  ({ book } = await load(page, id));
  const all = book.pages.flatMap((p) => p.elements);
  expect(all.find((e) => e.type === "ornament" && e.ornament === "compass")).toMatchObject({ flip: true, across: "above" });
  expect(all.find((e) => e.type === "shape" && e.dashed)).toBeDefined();
  expect(all.find((e) => e.type === "ornament" && e.art)).toMatchObject({ art: { name: "Welle", w: 40, h: 20 } });
  expect(JSON.stringify(book)).not.toContain("alert");
  await page.screenshot({ path: "data/e2e/gestaltung-editor.png" });
  expect(bad).toEqual([]);
});

test("M9: Schmuckrahmen an Foto, Fläche und gestalteter Seite", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Gerahmt" });
  const start = await load(page, id);
  await withAssets(page, start.book);
  start.book.pages[1].elements = [photoEl("a", photoId(0), [20, 20, 120, 90])];
  expect((await page.request.put(`/api/projects/${id}`, { data: start })).status()).toBe(200);
  const els = async () => { await saved(page); return (await load(page, id)).book.pages[1].elements; };
  await open(page, id);
  await page.keyboard.press("PageDown");
  await page.locator('[data-page="1"] [data-el="a"]').first().click();
  const pick = page.getByRole("group", { name: "Rahmen", exact: true });
  await pick.getByRole("button", { name: "Alte Landkarte" }).click();
  await expect(pick.getByRole("button", { name: "Alte Landkarte" })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "data/e2e/rahmen-foto.png" });
  expect((await els())[0]).toMatchObject({ frame: { kind: "scroll" }, polaroid: null });
  await pick.getByRole("button", { name: "Sofortbild" }).click();
  const [polaroid] = await els();
  expect(polaroid).toMatchObject({ frame: null });
  expect(polaroid.type === "photo" && polaroid.polaroid).toBeTruthy();
  await pick.getByRole("button", { name: "Ohne" }).click();
  expect((await els())[0]).toMatchObject({ frame: null, polaroid: null });

  await page.getByRole("tab", { name: "Gestaltung", exact: true }).click();
  await page.getByRole("group", { name: "Rahmen einfügen" }).getByRole("button", { name: "Tau" }).click();
  expect((await els()).find((e) => e.type === "shape")).toMatchObject({ shape: "rect", frame: { kind: "rope" } });
  await page.screenshot({ path: "data/e2e/rahmen-einfuegen.png" });

  await page.getByRole("tab", { name: "Vorlagen", exact: true }).click();
  await page.getByText("Rahmen der Fotos", { exact: true }).click();
  await page.getByRole("group", { name: "Rahmen der Fotos" }).getByRole("button", { name: "Holzrahmen" }).click();
  await page.screenshot({ path: "data/e2e/rahmen-vorlagen.png" });
  await page.getByRole("button", { name: "Foto im Rahmen" }).click();
  // Die Gestaltung lädt erst ihre Schriften, „Gespeichert“ kann noch vom Schritt davor stammen.
  await expect.poll(async () => (await els()).find((e) => e.type === "photo")).toMatchObject({ frame: { kind: "wood" }, polaroid: null });
  await page.screenshot({ path: "data/e2e/rahmen-gestaltung.png" });
  expect(bad).toEqual([]);
});

/** Eine Doppelseite mit allem, was M9 zeichnet */
const showcase = (photos: { id: string }[], b: Awaited<ReturnType<typeof load>>["book"]) => {
  for (const p of photos) b.assets[p.id] = p as never;
  b.style = structuredClone(ISLAND);
  for (const i of [1, 2]) b.pages[i].background = { type: "color", color: ISLAND.colors.paper };
  const orn = (id: string, ornament: string, r: number[], extra: object = {}) => ({ id, type: "ornament", ornament, art: null, x: r[0], y: r[1], w: r[2], h: r[3], rotation: 0, opacity: 1, across: "no", color: ISLAND.colors.ornament, flip: false, ...extra }) as never;
  const shape = (id: string, kind: string, r: number[], extra: object = {}) => ({ id, type: "shape", shape: kind, x: r[0], y: r[1], w: r[2], h: r[3], rotation: 0, opacity: 1, across: "no", fill: null, stroke: ISLAND.colors.accent, strokeWidth: 0.5, dashed: false, radius: 0, ...extra }) as never;
  b.pages[1].elements = [
    orn("o1", "palm", [-20, -20, 100, 100]), orn("o2", "palm", [150, 130, 110, 110], { rotation: 170, across: "below" }), orn("o3", "compass", [20, 150, 40, 40], { color: "#2c5a6b", opacity: 0.6, flip: true }),
    textEl("t1", "Seychellen", [20, 85, 170, 35], { font: "Great Vibes", sizePt: 60, color: ISLAND.colors.title, align: "center" }), shape("s1", "line", [80, 125, 50, 2]), shape("s2", "ellipse", [80, 150, 30, 20], { fill: "#d9b99a", dashed: true }), shape("s3", "rect", [120, 150, 25, 20], { radius: 5 }),
    ...(["line", "scroll", "corners", "wood", "rope", "deco", "stamp"] as const).map((kind, i) => shape(`f${i}`, "rect", [12 + i * 27, 175, 24, 22], { strokeWidth: 0, frame: { kind, width: kind === "scroll" ? 1.6 : 2.2, color: "#8a5c34", paper: "#e9d0a0" } })),
  ];
  b.pages[2].elements = [
    photoEl("p1", photoId(0), [0, -3, 213, 100]), photoEl("p2", photoId(1), [25, 105, 65, 80], { rotation: -4, shadow: 0.6, polaroid: { side: 3.5, bottom: 14, color: "#ffffff" }, caption: { text: "Gleich geht’s los!", font: "Dancing Script", sizePt: 14, color: "#2c5a6b" } }),
    photoEl("p3", photoId(2), [140, 15, 60, 60], { shadow: 0.4, frame: { kind: "scroll", width: 3.5, color: "#86552a", paper: "#e9d0a0" } }),
    textEl("t2", "Endlich war es so weit. Nach Monaten der Reisevorbereitungen saßen wir im Flugzeug.\nWochenendausflug zum Sonnenuntergang am Strand der Inselhauptstadt.", [105, 110, 80, 80], { font: "Cormorant Garamond", sizePt: 14, hyphenate: true, paragraphSpacing: 0.6 }),
  ];
};

test("M9: Editor und PDF stimmen bei Ornamenten, Formen, Sofortbild und Falz überein", async ({ browser }) => {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1000 }, baseURL: BASE })).newPage();
  await login(page);
  const id = await createBook(page, { title: "Vergleich M9" });
  const { photos } = await (await page.request.get("/api/albums/00000009-0000-4000-8000-000000000001")).json();
  await put(page, id, (b) => showcase(photos, b));
  const pdf = await exportPdf(page, id);
  await open(page, id);
  await page.keyboard.press("PageDown");
  for (const i of [1, 2]) {
    await expect(page.locator(`[data-page="${i}"]`)).toBeVisible();
    const [a, b] = [await shotPage(page, i), raster(pdf, i + 1)];
    writeFileSync(`data/e2e/gestaltung-${i + 1}-editor.png`, a);
    writeFileSync(`data/e2e/gestaltung-${i + 1}-pdf.png`, b);
    const d = await difference(a, b);
    console.log(`Seite ${i + 1}: mittlere Abweichung ${d.mean.toFixed(2)}, stark abweichend ${(d.off * 100).toFixed(2)} %`);
    expect.soft(d.mean).toBeLessThan(3);
    expect.soft(d.off).toBeLessThan(0.01);
  }
});

test("M9: CMYK ohne RGB auch mit Schatten, Ornamenten und Formen", async ({ page }) => {
  test.skip(!existsSync(ICC), "Kein CMYK-Profil auf diesem Rechner");
  const up = await page.request.post("/api/icc", { multipart: { file: { name: "p.icc", mimeType: "application/octet-stream", buffer: readFileSync(ICC) } }, headers: { origin: BASE } });
  const profile = await up.json();
  const id = await createBook(page, { title: "Vierfarbig M9" });
  const { photos } = await (await page.request.get("/api/albums/00000009-0000-4000-8000-000000000001")).json();
  await put(page, id, (b) => { showcase(photos, b); b.print.colorMode = "cmyk"; b.print.iccProfileId = profile.id; });
  for (const layout of ["pages", "spreads"]) {
    const info = await inspect(await exportPdf(page, id, { layout, marks: false }));
    expect(Object.keys(info.spaces).filter((s) => /RGB|ICC3|Lab/.test(s)), layout).toEqual([]);
    expect(Object.keys(info.operators).filter((o) => /rg/i.test(o)), layout).toEqual([]);
    expect(Object.values(info.fonts).every(Boolean)).toBe(true);
  }
});

test("M9: Agent gestaltet mit Buchstil und Auftakt; Namen in Bildunterschriften bleiben verborgen", async ({ page }) => {
  const r = await page.request.post("/api/tokens", { data: { name: "Gestalter", canWrite: true, days: 1 } });
  const a = await connect(BASE, (await r.json()).token);
  const book = await createBook(page, { title: "Vom Agenten gestaltet" });
  const options = await a.call("list_design_options");
  expect(options.gestaltungen.map((x: { design: string }) => x.design)).toContain("opening");
  expect(options.stile.map((x: { id: string }) => x.id)).toContain("inselzeit");
  const { fotos } = await a.call("list_photos", { book });
  let { revision } = await a.call("read_book", { book });
  ({ revision } = await a.call("set_style", { book, revision, style: "inselzeit", colors: { accent: "#aa8844" } }));
  const done = await a.call("apply_design", { book, revision, pages: [{ page: 2, design: "opening", photos: [fotos[0].id, fotos[1].id], texts: { overline: "Juni", title: "Am Meer", body: "Ein Tag am Strand.", caption: "Los geht es" } }] });
  expect(done.geaenderte_seiten).toEqual([2, 3]);
  revision = done.revision;
  const seite = await a.call("read_page", { book, page: 3 });
  const bild = seite.elemente.find((e: { polaroid?: object }) => e.polaroid);
  expect(bild.caption.text).toBe("Los geht es");
  ({ revision } = await a.call("edit_elements", { book, revision, change: [{ page: 3, id: bild.id, set: { caption: { text: "Ada und Bruno" } } }], add: [{ page: 2, type: "ornament", ornament: "compass", x: 80, y: 20, w: 30, h: 30 }] }));
  expect(JSON.stringify(await a.call("read_page", { book, page: 3 }))).not.toMatch(/Ada|Bruno/);
  expect(JSON.stringify(await a.call("read_book", { book }))).not.toMatch(/Ada|Bruno/);
  expect(await a.error("edit_elements", { book, revision, change: [{ page: 3, id: bild.id, set: { caption: { text: "[Person]" } } }] })).toContain("verborgenen Namen");
  expect(await a.error("apply_design", { book, revision, pages: [{ page: 1, design: "opening", photos: [] }] })).toContain("Doppelseite");
  expect((await a.call("check_book", { book })).fehler).toBe(0);
});
