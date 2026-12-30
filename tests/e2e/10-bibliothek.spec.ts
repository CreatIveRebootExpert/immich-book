import { expect, test, type Page } from "@playwright/test";
import { createBook, KEY, load, login, watch } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
});

const room = (page: Page) => page.getByTestId("room");
const shown = (page: Page) => expect(page.locator('[data-testid="room"][data-ready="1"]')).toBeVisible({ timeout: 30_000 });
/** Die Gegenstände im Raum sind per Tastatur erreichbar: anwählen und Enter. */
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).press("Enter");

test("Vorschaubilder: zwischengespeichert, nur für eigene Bücher", async ({ page, browser }) => {
  const id = await createBook(page, { title: "Vorschaubilder" });
  const url = `/api/projects/${id}/preview/0`;
  const first = await page.request.get(url);
  expect(first.status(), await first.text()).toBe(200);
  expect(first.headers()["content-type"]).toBe("image/jpeg");
  const again = await page.request.get(url, { headers: { "if-none-match": first.headers().etag } });
  expect(again.status()).toBe(304);
  expect((await page.request.get(`/api/projects/${id}/preview/cover`)).status()).toBe(200);
  for (const sheet of ["99", "-1", "abc"]) expect((await page.request.get(`/api/projects/${id}/preview/${sheet}`)).status(), sheet).toBe(404);

  const other = await browser.newContext();
  const stranger = await other.newPage();
  await login(stranger, "second");
  expect((await stranger.request.get(url)).status()).toBe(404);
  expect((await stranger.goto(`/projects/${id}/preview`))!.status()).toBe(404);
  await other.close();
});

test("3D-Vorschau: aus dem Editor öffnen und durchblättern", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Zum Blättern", pages: 6 });
  await page.goto(`/projects/${id}`);
  await page.getByRole("button", { name: "3D-Vorschau" }).click();
  await expect(page.locator('[data-testid="preview"][data-ready="1"]')).toBeVisible({ timeout: 40_000 });
  const label = page.getByTestId("preview-label");
  await expect(label).toHaveText("Titel");
  await page.getByRole("button", { name: "Weiter →" }).click();
  // Ohne eigenen Umschlag ist Seite 1 der Titel und liegt innen allein rechts.
  await expect(label).toHaveText("Seite 1");
  await page.keyboard.press("ArrowRight");
  await expect(label).toHaveText("Seiten 2–3");
  await page.keyboard.press("End");
  await expect(label).toHaveText("Rückseite");
  await expect(page.getByRole("button", { name: "Weiter →" })).toBeDisabled();
  await page.keyboard.press("Home");
  await expect(label).toHaveText("Titel");
  expect(bad).toEqual([]);
});

test("Raum: Buch aus dem Regal nehmen, Blanko vom Tisch wählen", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Im Regal" });
  await page.goto("/");
  await shown(page);
  await press(page, "Buch „Im Regal“");
  const panel = page.getByRole("complementary", { name: "Buch Im Regal" });
  await expect(panel.getByRole("link", { name: "Bearbeiten" })).toHaveAttribute("href", `/projects/${id}`);
  await expect(panel.getByRole("link", { name: "Durchblättern" })).toHaveAttribute("href", `/projects/${id}/preview`);
  await panel.getByRole("button", { name: "Löschen", exact: true }).press("Enter");
  await panel.getByRole("button", { name: "Endgültig löschen" }).press("Enter");
  await expect(page.getByRole("button", { name: "Buch „Im Regal“" })).toHaveCount(0);
  await expect(panel).toHaveCount(0);

  await press(page, "Neues Buch im Format A4 quer");
  await expect(page).toHaveURL("/projects/new?format=a4q");
  await page.getByRole("button", { name: /50 Medien/ }).click();
  await page.getByRole("button", { name: /\d\. Druck/ }).click();
  await expect(page.getByLabel(/^Breite/)).toHaveValue("297");
  await expect(page.getByLabel(/^Höhe/)).toHaveValue("210");
  expect(bad).toEqual([]);
});

test("Figur: Fenster mit MCP-Zugang, und sie hält das Buch, an dem ein Agent arbeitet", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Vom Agenten" });
  await page.goto("/");
  await shown(page);
  await press(page, "KI-Agent: MCP-Zugang");
  const dialog = page.getByRole("dialog", { name: "Zugang für Agenten (MCP)" });
  await dialog.getByLabel("Name des Zugangs").fill("Figurentest");
  await dialog.getByRole("button", { name: "Zugang erstellen" }).click();
  const command = dialog.getByTestId("access-command");
  const token = (await command.textContent())!.match(/Bearer ([\w-]+)/)![1];
  // Das Token gibt es nur einmal: Weder Escape noch ein Klick daneben schließen das Fenster.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.mouse.click(10, 500);
  await expect(command).toBeVisible();
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(room(page)).not.toHaveAttribute("data-figure", "waiting");

  const { revision } = await load(page, id);
  const change = await page.request.post("/api/mcp", {
    headers: { authorization: `Bearer ${token}`, accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "set_style", arguments: { book: id, revision, style: "kueste" } } },
  });
  expect(change.status(), await change.text()).toBe(200);
  await page.reload();
  await shown(page);
  await expect(room(page)).toHaveAttribute("data-figure", "busy");

  await press(page, "KI-Agent: MCP-Zugang");
  await dialog.getByRole("button", { name: "Figurentest widerrufen" }).first().click();
  await expect(dialog.getByRole("button", { name: "Figurentest widerrufen" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(bad).toEqual([]);
});

test("Liste: umschaltbar, bleibt gemerkt und ist auf schmalen Fenstern voreingestellt", async ({ page }) => {
  const id = await createBook(page, { title: "In der Liste" });
  await page.goto("/");
  await shown(page);
  // Im Raum gibt es keine Kopfzeile: Alles ist ein Gegenstand, per Tastatur erreichbar.
  await expect(page.locator("header")).toHaveCount(0);
  for (const name of ["Einstellungen", "Abmelden"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(1);
  await press(page, "Liste");
  await expect(room(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "In der Liste" })).toHaveAttribute("href", `/projects/${id}`);
  await page.reload();
  await expect(page.getByRole("link", { name: "In der Liste" })).toBeVisible();
  await page.getByRole("button", { name: "KI-Agent" }).click();
  await expect(page.getByRole("dialog", { name: "Zugang für Agenten (MCP)" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Raum", exact: true }).click();
  await shown(page);

  await page.evaluate(() => localStorage.clear());
  await page.setViewportSize({ width: 390, height: 800 });
  await page.reload();
  await expect(page.getByRole("link", { name: "In der Liste" })).toBeVisible();
  await expect(room(page)).toHaveCount(0);
});
