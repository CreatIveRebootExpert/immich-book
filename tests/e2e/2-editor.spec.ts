import { expect, test } from "@playwright/test";
import { createBook, KEY, load, login, open, photoEl, photoId, put, saved, textEl, watch, withAssets } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
});

test("M2: Formatwechsel erhält Inhalte und meldet neue Konflikte", async ({ page }) => {
  const id = await createBook(page, { title: "Format" });
  const before = await put(page, id, (b) => { b.pages[1].elements = [photoEl("p", photoId(0), [20, 20, 120, 80]), textEl("t", "Hallo Übermaß", [20, 120, 120, 20])]; });
  await put(page, id, (b) => withAssetsSync(b, before));
  await withBookAssets(page, id);
  await open(page, id);
  const g = page.locator('[data-page="0"]');
  const attr = (n: string, a: string) => g.locator(`[data-guide=${n}]`).getAttribute(a).then(Number);
  expect([await attr("trim", "width"), await attr("safe", "x"), await attr("safe", "y"), await attr("bleed", "x"), await attr("bleed", "width")]).toEqual([210, 12, 8, -3, 216]);
  await page.getByRole("button", { name: "Druck" }).click();
  await page.getByLabel("Beschnitt (mm)").fill("50");
  await page.keyboard.press("Tab");
  await expect(page.getByText("Mehr als 20 mm Beschnitt")).toBeVisible();
  await expect(page.getByRole("button", { name: "Übernehmen und prüfen" })).toBeDisabled();
  await page.getByLabel("Beschnitt (mm)").fill("3");
  await page.keyboard.press("Tab");
  await page.getByLabel("Breite (mm)").fill("297");
  await page.keyboard.press("Tab");
  await page.getByLabel("Sicherheitsabstand (mm)").fill("40");
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "Übernehmen und prüfen" }).click();
  await expect(page.getByTestId("issues").locator("[data-code]").first()).toBeVisible();
  await page.getByRole("button", { name: "Schließen" }).click();
  await saved(page);
  await expect.poll(async () => (await load(page, id)).book.print.width).toBe(297);
  const { book } = await load(page, id);
  expect(book.pages[1].elements.map((e) => e.id)).toEqual(["p", "t"]);
});
function withAssetsSync(b: { assets: object }, from: { assets: object }) { Object.assign(b.assets, from.assets); }
async function withBookAssets(page: import("@playwright/test").Page, id: string, album?: string) {
  const { revision, book } = await load(page, id);
  await withAssets(page, book, album);
  expect((await page.request.put(`/api/projects/${id}`, { data: { revision, book } })).status()).toBe(200);
}

test("M3: Maus- und Tastaturaktionen, 50 Schritte zurück und vor, Neuladen", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Bedienung" });
  await put(page, id, (b) => { b.pages[1].elements = [photoEl("a", photoId(0), [30, 30, 90, 60]), photoEl("b", photoId(2), [30, 120, 90, 60])]; });
  await withBookAssets(page, id);
  await open(page, id);
  await page.keyboard.press("PageDown");
  const start = (await load(page, id)).book.pages;
  const el = (n: string) => page.locator(`[data-page="1"] [data-el="${n}"]`);
  await expect(el("a")).toBeVisible();
  const drag = async (from: { x: number; y: number }, dx: number, dy: number, keys: string[] = []) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (const k of keys) await page.keyboard.down(k);
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 3 });
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 3 });
    await page.mouse.up();
    for (const k of keys) await page.keyboard.up(k);
  };
  const mid = async (n: string) => { const b = (await el(n).locator("image").boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const now = async () => { await saved(page); await page.waitForTimeout(1200); await saved(page); return (await load(page, id)).book.pages[1].elements; };
  await drag(await mid("a"), 60, 45, ["Alt"]);
  let e = await now();
  expect(e[0].x).toBeGreaterThan(40); expect(e[0].y).toBeGreaterThan(38);
  const handle = async (h: string) => { const b = (await page.locator(`[data-handle="${h}"]`).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const w = e[0].w;
  await drag(await handle("se"), 40, 30);
  await drag(await handle("rotate"), 70, 40);
  e = await now();
  expect(e[0].w).toBeGreaterThan(w + 5); expect(Math.abs(e[0].rotation)).toBeGreaterThan(10);
  // Ausschnitt im Rahmen
  const m = await mid("b");
  await page.mouse.dblclick(m.x, m.y);
  await page.mouse.wheel(0, -400);
  await drag(m, 50, 0);
  await page.keyboard.press("Escape");
  e = await now();
  const b = e.find((x) => x.id === "b")!;
  expect(b.type === "photo" && b.crop.zoom > 1.5 && b.crop.cx < 0.5).toBe(true);
  expect(b.x).toBe(30);
  // Ebenen, Mehrfachauswahl, Ausrichten, Duplizieren
  await page.keyboard.press("[");
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.locator("[data-selected]")).toHaveCount(2);
  await page.getByRole("button", { name: "Links ausrichten" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-selected]")).toHaveCount(0);
  const undo = page.getByRole("button", { name: "Rückgängig" });
  let n = 0;
  while (await undo.isEnabled()) { await undo.click(); n++; }
  expect(n).toBeGreaterThanOrEqual(5);
  await now();
  expect((await load(page, id)).book.pages).toEqual(start);
  await page.keyboard.press("ControlOrMeta+a");
  for (let i = 0; i < 25; i++) { await page.keyboard.press("ControlOrMeta+d"); await page.keyboard.press(i % 2 ? "Shift+ArrowRight" : "ArrowDown"); }
  await page.keyboard.press("Escape");
  await now();
  const end = (await load(page, id)).book.pages;
  for (let i = 0; i < 50; i++) await page.keyboard.press("ControlOrMeta+z");
  await now();
  expect((await load(page, id)).book.pages).toEqual(start);
  for (let i = 0; i < 50; i++) await page.keyboard.press("ControlOrMeta+Shift+z");
  await now();
  expect((await load(page, id)).book.pages).toEqual(end);
  await page.reload();
  await expect(page.getByTestId("photo-count")).toBeVisible();
  await page.keyboard.press("PageDown");
  await expect(page.locator('[data-page="1"] [data-el]')).toHaveCount(end[1].elements.length);
  expect((await load(page, id)).book.pages).toEqual(end);
  expect(bad).toEqual([]);
});

test("M3: zwei Tabs überschreiben sich nicht unbemerkt", async ({ page, context }) => {
  const id = await createBook(page, { title: "Zwei Tabs" });
  await open(page, id);
  const other = await context.newPage();
  await open(other, id);
  await page.getByRole("button", { name: "Text hinzufügen" }).click();
  await expect.poll(async () => (await load(page, id)).book.pages[0].elements.length).toBe(1);
  await other.getByRole("button", { name: "Leeren Fotorahmen hinzufügen" }).click();
  await expect(other.getByText("Das Buch wurde woanders geändert")).toBeVisible();
  expect((await load(page, id)).book.pages[0].elements[0].type).toBe("text");
  await other.getByRole("button", { name: "Gespeicherten Stand laden" }).click();
  await expect(other.locator("[data-page] [data-el]")).toHaveCount(1);
  const { versions } = await (await page.request.get(`/api/projects/${id}/versions`)).json();
  expect(versions.length).toBeGreaterThan(0);
});
