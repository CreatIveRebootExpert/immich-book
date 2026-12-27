import { expect, test, type Page } from "@playwright/test";
import { preflight } from "../../src/lib/export/preflight";
import type { Element } from "../../src/lib/book/types";
import { CLAUDE_KEY, createBook, KEY, LARGE, load, login, open, put, saved, textEl, watch } from "./helpers";

const CLAUDE = "http://127.0.0.1:3197";
type Sent = { model: string; system: string; output_config: { effort: string }; fallbacks: unknown; messages: { content: { type: string; text?: string }[] }[] };
const setMode = (page: Page, mode: string) => page.request.post(`${CLAUDE}/__mode`, { data: { mode } });
const sent = async (page: Page) => (await (await page.request.get(`${CLAUDE}/__requests`)).json()) as { requests: Sent[]; aborted: number };

// Der Nachbau hat einen gemeinsamen Zustand, deshalb nacheinander.
test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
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
  expect(all.length).toBe(48);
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
  await page.getByRole("checkbox", { name: /Personennamen/ }).click();
  await expect(page.getByRole("checkbox", { name: /Personennamen/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /Fotos mitsenden/ }).click();
  await expect(page.getByTestId("ai-estimate")).toContainText("mit Bildern");
  await setMode(page, "ok");
  await page.getByRole("button", { name: "Vorschlag von Claude holen" }).click();
  await expect(page.getByTestId("proposal")).toBeVisible();
  const { requests } = await sent(page);
  expect(requests.flatMap((r) => r.messages[0].content.filter((c) => c.type === "image"))).toHaveLength(48);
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

test("M6: großes Album läuft in Abschnitten", async ({ page }) => {
  const id = await createBook(page, { title: "Groß", pages: 60, album: LARGE });
  await open(page, id);
  await start(page, "Ganzes Buch");
  await expect(page.getByTestId("proposal").locator("li")).toHaveCount(60, { timeout: 20_000 });
  expect((await sent(page)).requests).toHaveLength(2);
});
