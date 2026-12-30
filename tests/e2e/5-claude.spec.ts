import { expect, test, type Page } from "@playwright/test";
import { preflight } from "../../src/lib/export/preflight";
import type { Element } from "../../src/lib/book/types";
import { CLAUDE_KEY, createBook, LARGE, load, login, open, put, saved, textEl, watch } from "./helpers";

const CLAUDE = "http://127.0.0.1:3197";
type Sent = { model: string; system: string; output_config: { effort: string }; fallbacks: unknown; messages: { content: { type: string; text?: string }[] }[] };
const setMode = (page: Page, mode: string) => page.request.post(`${CLAUDE}/__mode`, { data: { mode } });
const sent = async (page: Page) => (await (await page.request.get(`${CLAUDE}/__requests`)).json()) as { requests: Sent[]; aborted: number };

// Der Nachbau hat einen gemeinsamen Zustand, deshalb nacheinander.
test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ page }) => {
  await login(page);
  expect((await page.request.put("/api/anthropic/key", { data: { key: CLAUDE_KEY } })).status()).toBe(200);
  await setMode(page, "ok");
});
async function start(page: Page, mode: string) {
  await page.getByRole("button", { name: "Anordnen" }).click();
  await page.getByRole("radio", { name: mode }).check();
  await expect(page.getByTestId("ai-estimate")).toContainText("Geschätzt etwa");
  await page.getByRole("button", { name: "Vorschlag von Claude holen" }).click();
}
const accept = (page: Page) => page.getByRole("button", { name: "Übernehmen", exact: true }).click();
const photosOf = (els: Element[]) => els.flatMap((e) => (e.type === "photo" && e.assetId ? [e.assetId] : []));

test("M6: ganzes Buch, gesperrte Seite bleibt, Abstände stimmen, keine doppelten Fotos, ein Undo-Schritt", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Sommer mit Ada", pages: 16 });
  const before = await put(page, id, (b) => { b.pages[3].locked = true; b.pages[3].elements = [textEl("fest", "Bleibt", [30, 30, 80, 20])]; });
  await open(page, id);
  await start(page, "Ganzes Buch");
  await expect(page.getByTestId("proposal").locator("li")).toHaveCount(15);
  expect((await load(page, id)).book.pages).toEqual(before.pages);
  await accept(page);
  await expect.poll(async () => (await load(page, id)).book.pages[0].elements.length).toBeGreaterThan(0);
  const { book } = await load(page, id);
  expect(book.pages[3]).toEqual(before.pages[3]);
  const all = book.pages.flatMap((p) => photosOf(p.elements));
  expect(new Set(all).size).toBe(all.length);
  // 48 Fotos abzüglich der drei schwächeren aus den Serien
  expect(all.length).toBe(45);
  expect(preflight(book, () => null).filter((i) => ["gap", "text-safe", "bleed", "missing", "face-trim"].includes(i.code))).toEqual([]);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await saved(page);
  await expect.poll(async () => (await load(page, id)).book.pages).toEqual(before.pages);
  const { requests } = await sent(page);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default", output_config: { effort: "medium" } });
  expect(bad).toEqual([]);
});

test("M6: ohne Freigabe gehen weder Bilder noch Namen, Dateinamen oder IDs hinaus; mit Freigabe schon", async ({ page }) => {
  const id = await createBook(page, { title: "Sommer mit Ada", pages: 8 });
  await open(page, id);
  await start(page, "Ganzes Buch");
  await expect(page.getByTestId("proposal")).toBeVisible();
  const [first] = (await sent(page)).requests;
  const text = JSON.stringify(first);
  expect(first.messages[0].content.map((c) => c.type)).toEqual(["text"]);
  expect(text).not.toMatch(/base64|image\/jpeg|IMG_|\.JPG|\.HEIC|0000-4000-8000|mock-key/i);
  expect(text).not.toMatch(/\bAda\b|\bBen\b/);
  expect(text).toContain("Husum");
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await page.getByRole("radio", { name: "Ganzes Buch" }).check();
  await page.getByRole("checkbox", { name: /Personennamen/ }).click();
  await expect(page.getByRole("checkbox", { name: /Personennamen/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /Fotos mitsenden/ }).click();
  await expect(page.getByTestId("ai-estimate")).toContainText("mit Bildern");
  await setMode(page, "ok");
  await page.getByRole("button", { name: "Vorschlag von Claude holen" }).click();
  await expect(page.getByTestId("proposal")).toBeVisible();
  const { requests } = await sent(page);
  expect(requests.flatMap((r) => r.messages[0].content.filter((c) => c.type === "image"))).toHaveLength(45);
  expect(JSON.stringify(requests.map((r) => r.messages[0].content.filter((c) => c.type === "text")))).toMatch(/\bAda\b/);
});

test("M6: einzelne Seite ändert nur diese Seite", async ({ page }) => {
  const id = await createBook(page, { title: "Seite", pages: 6 });
  await open(page, id);
  await page.keyboard.press("PageDown");
  const before = (await load(page, id)).book.pages;
  await start(page, "Diese Seite");
  await accept(page);
  await expect.poll(async () => (await load(page, id)).book.pages.filter((p, i) => JSON.stringify(p) !== JSON.stringify(before[i])).length).toBe(1);
  const after = (await load(page, id)).book.pages;
  expect(photosOf(after[1].elements).length).toBeGreaterThan(0);
});

test("M6: nur Texte lässt jede Geometrie unverändert und verwirft zu lange Texte", async ({ page }) => {
  const id = await createBook(page, { title: "Texte" });
  const before = await put(page, id, (b) => { b.pages[1].elements = [textEl("t", "Alt", [30, 30, 100, 20], { rotation: 5 })]; b.pages[2].elements = [textEl("u", "", [30, 60, 100, 20])]; });
  await open(page, id);
  await setMode(page, "bad");
  await start(page, "Nur Texte");
  await expect(page.getByText("2 passten nicht in ihren Rahmen")).toBeVisible();
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await setMode(page, "ok");
  await page.getByRole("radio", { name: "Nur Texte" }).check();
  await page.getByRole("button", { name: "Vorschlag von Claude holen" }).click();
  await accept(page);
  await expect.poll(async () => JSON.stringify((await load(page, id)).book.pages)).toContain("Ein Tag am Meer");
  const strip = (pages: typeof before.pages) => pages.map((p) => ({ ...p, elements: p.elements.map((e) => ({ ...e, text: "" })) }));
  expect(strip((await load(page, id)).book.pages)).toEqual(strip(before.pages));
});

test("M6: fehlerhafte Vorschläge werden repariert", async ({ page }) => {
  const id = await createBook(page, { title: "Repariert", pages: 14 });
  await open(page, id);
  await setMode(page, "bad");
  await start(page, "Ganzes Buch");
  await expect(page.getByText("hat die regelbasierte Anordnung ergänzt")).toBeVisible();
  await accept(page);
  await expect.poll(async () => (await load(page, id)).book.pages[0].elements.length).toBeGreaterThan(0);
  const { book } = await load(page, id);
  const all = book.pages.flatMap((p) => photosOf(p.elements));
  expect(new Set(all).size).toBe(all.length);
  expect(all.every((a) => book.assets[a])).toBe(true);
});

test("M6: Ablehnung, Abbruch der Antwort, Rate-Limit und ungültige Antwort lassen das Buch unverändert", async ({ page }) => {
  const id = await createBook(page, { title: "Fehler" });
  const before = (await load(page, id));
  await open(page, id);
  await page.getByRole("button", { name: "Anordnen" }).click();
  await page.getByRole("radio", { name: "Ganzes Buch" }).check();
  const go = page.getByRole("button", { name: "Vorschlag von Claude holen" });
  for (const [mode, text] of [["refusal", "abgelehnt"], ["max", "zu lang"], ["schema", "keine verwertbare Antwort"], ["invalid", "keine verwertbare Antwort"], ["rate", "Anfragelimit"]]) {
    await setMode(page, mode);
    await go.click();
    await expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();
    await expect(page.getByTestId("proposal")).toHaveCount(0);
  }
  await setMode(page, "slow");
  await go.click();
  await expect(page.getByText("Claude schreibt")).toBeVisible();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByText("Abgebrochen. Das Buch bleibt unverändert.")).toBeVisible();
  await expect.poll(async () => (await sent(page)).aborted).toBe(1);
  expect(await load(page, id)).toEqual(before);
  await setMode(page, "ok");
  await go.click();
  await expect(page.getByTestId("proposal")).toBeVisible();
});

test("Sparsam: Claude bekommt je Kapitel nur eine Zusammenfassung und ändert nur die Texte", async ({ page }) => {
  const bad = watch(page);
  const id = await createBook(page, { title: "Sommer mit Ada", pages: 30 });
  await open(page, id);
  await page.getByRole("button", { name: "Anordnen" }).click();
  await expect(page.getByRole("radio", { name: /Sparsam/ })).toBeChecked();
  // Die Bildfreigabe gilt hier nicht: Sparsam sendet nie Fotos.
  await expect(page.getByRole("checkbox", { name: /Fotos mitsenden/ })).toHaveCount(0);
  await page.request.patch(`/api/projects/${id}`, { data: { aiAllowImages: true } });
  await expect(page.getByTestId("ai-estimate")).toContainText("in 5 Kapiteln, nur Metadaten");
  await page.getByRole("button", { name: "Vorschlag von Claude holen" }).click();
  await expect(page.getByText("5 von 5 Kapiteltexten geschrieben.")).toBeVisible();
  await accept(page);
  await expect.poll(async () => JSON.stringify((await load(page, id)).book.pages)).toContain("Ein langer Tag am Wasser.");
  const { requests } = await sent(page);
  expect(requests).toHaveLength(1);
  expect(requests[0].output_config.effort).toBe("low");
  expect(requests[0].messages[0].content.map((c) => c.type)).toEqual(["text"]);
  const text = JSON.stringify(requests[0]);
  expect(text).not.toMatch(/IMG_|0000-4000-8000|\bAda\b|\bBruno\b/);
  expect(text.length).toBeLessThan(6000);
  expect(bad).toEqual([]);
});

test("Sparsam im Assistenten: Buch anlegen, Kosten sehen, Texte übernehmen", async ({ page }) => {
  await page.goto("/projects/new");
  await page.getByRole("button", { name: /50 Medien/ }).click();
  await expect(page.getByRole("radio", { name: /Alle 48 Fotos/ })).toBeChecked();
  const next = page.getByRole("button", { name: "Weiter" });
  await next.click();
  await next.click();
  await next.click();
  await page.getByLabel(/Anlass/).fill("Erste Reise mit Ada");
  await next.click();
  await next.click();
  await next.click();
  await next.click();
  await page.getByLabel("Titel von Kapitel 1").fill("Ankunft");
  await next.click();
  await page.getByRole("radio", { name: /Claude, sparsam/ }).check();
  await page.getByRole("button", { name: "Buch anlegen", exact: true }).click();
  await expect(page.getByTestId("ai-estimate")).toContainText("Geschätzt etwa");
  expect((await sent(page)).requests).toHaveLength(0);
  await page.getByRole("button", { name: "Texte von Claude holen" }).click();
  await expect(page.getByTestId("chapter-texts")).toContainText("Ankunft");
  await page.getByRole("button", { name: "Texte übernehmen und Buch öffnen" }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{12,}$/);
  const { book } = await load(page, page.url().split("/").at(-1)!);
  expect(JSON.stringify(book.pages)).toContain("Ein langer Tag am Wasser.");
  expect(JSON.stringify(book.pages)).toContain("Ankunft");
  const [request] = (await sent(page)).requests;
  expect(JSON.stringify(request)).not.toMatch(/\bAda\b/);
});

test("M6: großes Album läuft in Abschnitten", async ({ page }) => {
  const id = await createBook(page, { title: "Groß", pages: 60, album: LARGE });
  await open(page, id);
  await start(page, "Ganzes Buch");
  await expect(page.getByTestId("proposal").locator("li")).toHaveCount(60, { timeout: 20_000 });
  expect((await sent(page)).requests).toHaveLength(2);
});

test("Sparsam mit Reise: Claude bekommt Ortsnamen, aber keine Koordinaten", async ({ page }) => {
  await page.goto("/projects/new");
  await page.getByRole("button", { name: /50 Medien/ }).click();
  await expect(page.getByRole("radio", { name: /Alle 48 Fotos/ })).toBeChecked();
  await page.getByRole("button", { name: /\d\. Serien/ }).click();
  await expect(page.getByRole("status")).toContainText("3 Serien");
  await page.getByRole("button", { name: /\d\. Kapitel/ }).click();
  await page.getByRole("radio", { name: "Reise" }).check();
  await page.getByRole("button", { name: "Sammelspot von Kapitel 1 bearbeiten" }).click();
  await page.getByTestId("trip-panel").getByLabel("Name").fill("Bei Ada");
  await page.getByRole("checkbox", { name: /Reiseroute/ }).check();
  await expect(page.getByTestId("preview")).toContainText("4 Kapitel");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("radio", { name: /Claude, sparsam/ }).check();
  await expect(page.getByText("Dazu die Namen der Sammelspots")).toBeVisible();
  await page.getByRole("button", { name: "Buch anlegen", exact: true }).click();
  await expect(page.getByTestId("ai-estimate")).toContainText("Geschätzt etwa");
  await page.getByRole("button", { name: "Texte von Claude holen" }).click();
  await page.getByRole("button", { name: "Texte übernehmen und Buch öffnen" }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{12,}$/);
  const { book } = await load(page, page.url().split("/").at(-1)!);
  const saved = JSON.stringify(book);
  expect(saved).toContain("Unsere Route");
  expect(saved).toContain("Bei Ada");
  expect(saved).toContain("Ein langer Tag am Wasser.");
  expect(saved).not.toMatch(/"gps"|54\.477/);
  const request = JSON.stringify((await sent(page)).requests[0]);
  expect(request).toContain("Skagen");
  expect(request).not.toMatch(/\bAda\b|54\.4|57\.7|gps|radius/);
});
