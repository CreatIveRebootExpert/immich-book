import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { close, inspect } from "../check-pdf";
import { connect } from "../mcp-client";
import { accounts, CLAUDE_KEY, KEY, load, photoId, put, saved, textEl, watch } from "../e2e/helpers";

const ICC = process.env.TEST_ICC || "/Library/ColorSync/Profiles/ISOcoated_v2_300_eci.icc";

test("M7: Anmeldung, Album, Auto-Layout, Claude, Nacharbeit, CMYK-Export, Neustart, Konto löschen", async ({ page, browser }) => {
  test.skip(!existsSync(ICC), "Kein CMYK-Profil auf diesem Rechner");
  const bad = watch(page);
  await page.goto("/");
  await page.getByLabel("Benutzername").fill(accounts.admin.username);
  await page.getByLabel(/Passwort/).fill(accounts.admin.password);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Meine Bücher" })).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel("API-Key").fill(KEY);
  await page.getByRole("button", { name: "Prüfen und speichern" }).click();
  await expect(page.getByText("Verbunden mit")).toBeVisible();
  await page.locator('input[accept=".icc,.icm"]').setInputFiles(ICC);
  await expect(page.getByRole("button", { name: "Entfernen" })).toBeVisible();

  await page.getByLabel("Anthropic-Schlüssel").fill(CLAUDE_KEY);
  await page.getByRole("button", { name: "Schlüssel hinterlegen" }).click();
  await expect(page.getByRole("checkbox", { name: /Anordnung mit Claude/ })).toBeChecked();
  await page.getByLabel("Name des Zugangs").fill("Abnahme");
  await page.getByRole("button", { name: "Zugang erstellen" }).click();
  const command = (await page.getByTestId("access-command").textContent())!;

  await page.goto("/projects/new");
  await page.getByRole("button", { name: /50 Medien/ }).click();
  await expect(page.getByRole("radio", { name: /Alle 48 Fotos/ })).toBeChecked();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Titel", { exact: true }).fill("Abnahme");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Farbraum des PDF").selectOption("cmyk");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Seiten", { exact: true }).fill("24");
  await page.getByLabel("Seiten", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Leeres Buch anlegen" }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{12,}$/);
  const id = page.url().split("/").at(-1)!;

  await page.getByRole("button", { name: "Anordnen" }).click();
  await page.getByRole("button", { name: "Ganzes Buch anordnen" }).click();
  await page.getByRole("button", { name: "Übernehmen", exact: true }).click();
  await saved(page);
  await page.getByRole("button", { name: "Anordnen" }).click();
  await page.getByRole("radio", { name: "Ganzes Buch" }).check();
  await expect(page.getByTestId("ai-estimate")).toBeVisible();
  await page.getByRole("button", { name: "Vorschlag von Claude holen" }).click();
  await page.getByRole("button", { name: "Übernehmen", exact: true }).click();
  await saved(page);

  // Agent im Container: ändern, ansehen, prüfen
  const agent = await connect(new URL(page.url()).origin, /Bearer ([^"]+)"/.exec(command)![1]);
  const { revision } = await agent.call("read_book", { book: id });
  const done = await agent.call("set_background", { book: id, revision, pages: [5], background: { type: "color", color: "#dde6ee" } });
  expect(done.geaenderte_seiten).toEqual([5]);
  expect(await agent.error("view_page", { book: id, page: 5 })).toContain("Freigaben");
  expect((await page.request.patch(`/api/projects/${id}`, { data: { aiAllowImages: true } })).status()).toBe(200);
  expect((await agent.raw("view_page", { book: id, page: 5 })).content[0].type).toBe("image");
  await agent.call("check_book", { book: id });
  await page.reload();
  await expect(page.getByTestId("photo-count")).toBeVisible();

  // Nacharbeit mit der Maus
  await page.keyboard.press("PageDown");
  const photo = page.locator('[data-page="1"] [data-el]').first();
  const before = (await load(page, id)).book.pages[1].elements;
  const box = (await photo.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 + 15, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => JSON.stringify((await load(page, id)).book.pages[1].elements)).not.toBe(JSON.stringify(before));
  await saved(page);

  // Text auf zwei Seiten, in zwei Schriften
  // HDR-Foto: Decoder und Rechen-Thread müssen auch im Container laufen. Immichs flaue Fassung zeigt Weiß als 148.
  const hdr = await sharp(await (await page.request.get(`/api/assets/${photoId(45)}/image?size=large`)).body()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(hdr.data[(Math.floor(hdr.info.height / 4) * hdr.info.width + Math.floor(hdr.info.width / 6)) * 3]).toBeGreaterThan(205);
  await put(page, id, (b) => { b.pages[2].elements.push(textEl("t1", "Größe Übermaß", [20, 20, 150, 20])); b.pages[3].elements.push(textEl("t2", "Straße am Meer", [20, 20, 150, 20], { font: "Inter", bold: true })); });
  await page.reload();

  await page.getByRole("button", { name: "Export" }).click();
  const force = page.getByLabel(/^Trotz/);
  await expect(page.getByText(/Fehler, |Keine Auffälligkeiten/).first()).toBeVisible();
  if (await force.count()) await force.check();
  await page.getByRole("button", { name: "Export starten" }).click();
  const link = page.getByRole("link", { name: /PDF laden/ });
  await expect(link).toBeVisible({ timeout: 90_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  const pdf = readFileSync((await download.path())!);
  const info = await inspect(pdf);
  expect(info.pages).toHaveLength(24);
  expect(Object.keys(info.spaces).filter((s) => /RGB|ICC3|Lab/.test(s))).toEqual([]);
  expect(info.intent).toContain("Coated");
  expect(Object.keys(info.fonts).join()).toMatch(/Inter/);
  expect(Object.keys(info.fonts).join()).toMatch(/Lora/);
  expect(Object.values(info.fonts).every(Boolean)).toBe(true);
  expect(info.pages.every((p) => close(p.bleed.w - p.trim.w, 6))).toBe(true);
  console.log(`PDF ${(pdf.length / 1e6).toFixed(1)} MB, ${info.pages.length} Seiten, ${Object.keys(info.fonts).length} Schriften`);

  // Daten überstehen einen Neustart
  const stored = await load(page, id);
  expect(bad).toEqual([]);
  await page.goto("about:blank");
  execSync(process.env.RESTART!, { stdio: "ignore" });
  await expect.poll(() => page.request.get("/login").then((r) => r.status(), () => 0), { timeout: 40_000 }).toBe(200);
  expect(await load(page, id)).toEqual(stored);

  // Gelöschtes Konto: Sitzung endet sofort
  await page.goto("/settings");
  await page.getByLabel("Benutzername").fill(accounts.second.username);
  await page.getByLabel(/Passwort/).fill(accounts.second.password);
  await page.getByRole("button", { name: "Nutzer anlegen" }).click();
  const b = await (await browser.newContext()).newPage();
  await b.goto("/login");
  await b.getByLabel("Benutzername").fill(accounts.second.username);
  await b.getByLabel(/Passwort/).fill(accounts.second.password);
  await b.getByRole("button", { name: "Anmelden" }).click();
  await expect(b.getByRole("heading", { name: "Meine Bücher" })).toBeVisible();
  await page.locator("summary", { hasText: "Löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.locator("summary", { hasText: "Löschen" })).toHaveCount(0);
  expect((await b.request.get("/api/projects/x")).status()).toBe(401);
});
