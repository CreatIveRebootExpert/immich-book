import { expect, test } from "@playwright/test";
import { preflight } from "../../src/lib/export/preflight";
import { KEY, load, login, watch } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
});

test("Assistent: legt ein fertig gestaltetes Buch mit Stil, Titelseite und Kapiteln an", async ({ page }) => {
  const bad = watch(page);
  await page.goto("/projects/new");
  const next = page.getByRole("button", { name: "Weiter" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: /50 Medien/ }).click();
  await expect(page.getByRole("radio", { name: /Alle 48 Fotos/ })).toBeChecked();
  await next.click();
  await next.click();
  // Das Test-Immich meldet drei Duplikatpaare, je eines davon bleibt draußen.
  await expect(page.getByRole("status")).toContainText("3 Serien, 3 Fotos bleiben draußen");
  const second = page.getByRole("button", { name: /^Serie 1, Foto [12] behalten$/ });
  const dropped = second.and(page.locator('[aria-pressed="false"]'));
  const label = await dropped.getAttribute("aria-label");
  await dropped.click();
  await expect(page.getByRole("status")).toContainText("3 Serien, 2 Fotos bleiben draußen");
  await page.getByRole("button", { name: label!, exact: true }).click();
  await expect(page.getByRole("status")).toContainText("3 Serien, 3 Fotos bleiben draußen");
  await next.click();
  await page.getByLabel("Titel", { exact: true }).fill("Küstenreise");
  await page.getByLabel(/Untertitel/).fill("Sechs Tage im Norden");
  await next.click();
  await next.click();
  await page.getByLabel("Seiten", { exact: true }).fill("30");
  await page.getByLabel("Seiten", { exact: true }).press("Enter");
  await next.click();
  await page.getByRole("button", { name: "Buchstil Küste" }).click();
  await expect(page.getByTestId("preview")).toContainText("5 Kapitel");
  await expect(page.getByTestId("preview").locator("svg")).toHaveCount(6);
  await next.click();
  await page.getByLabel("Titel von Kapitel 2").fill("Am Watt");
  // Der sechste Tag hat zu wenige Fotos für ein eigenes Kapitel; außen vor bleiben nur Serienbilder.
  await expect(page.getByTestId("preview")).toContainText("3 Fotos aus Serien bleiben draußen. Alle übrigen Fotos sind untergebracht.");
  // Mit Claude-Schlüssel folgt noch der Schritt „Texte“; andere Tests hinterlegen ihn im selben Konto.
  const textStep = page.getByRole("button", { name: /\d\. Texte/ });
  if (await textStep.count()) await textStep.click();
  await page.getByRole("button", { name: "Buch anlegen", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{12,}$/);
  await expect(page.getByTestId("photo-count")).toBeVisible();

  const { book } = await load(page, page.url().split("/").at(-1)!);
  const texts = (i: number) => book.pages[i].elements.flatMap((e) => (e.type === "text" ? [e.text] : []));
  expect(book.style.id).toBe("kueste");
  expect(book.pages).toHaveLength(30);
  expect(book.pages.every((p) => p.background.type === "color" && p.background.color === "#f2f6f6")).toBe(true);
  expect(texts(0)).toEqual(expect.arrayContaining(["Küstenreise", "Sechs Tage im Norden"]));
  expect(book.pages.flatMap((_p, i) => texts(i))).toContain("Am Watt");
  const used = book.pages.flatMap((p) => p.elements.flatMap((e) => (e.type === "photo" ? [e.assetId!] : [])));
  expect(new Set(used).size).toBe(used.length);
  expect(used.every((id) => book.assets[id])).toBe(true);
  // Die Serien lassen sich im Editor wieder abschalten.
  await page.getByRole("button", { name: "Serien", exact: true }).click();
  await expect(page.getByTestId("series").locator("li")).toHaveCount(3);
  // Der Haken folgt erst, wenn gespeichert ist.
  await page.getByRole("checkbox", { name: "Aus Serien nur das beste Foto" }).click();
  await expect(page.getByTestId("series")).toHaveCount(0);
  expect(bad).toEqual([]);
});

test("Gesperrte Personen: Assistent, Editor und Agent meiden sie", async ({ page }) => {
  const bad = watch(page);
  const ada = "00000006-0000-4000-8000-000000000000";
  await page.goto("/projects/new");
  await page.getByRole("button", { name: /50 Medien/ }).click();
  const next = page.getByRole("button", { name: "Weiter" });
  await next.click();
  await page.getByRole("button", { name: "Ada sperren" }).click();
  await expect(page.getByRole("status")).toContainText(/Fotos werden weggelassen, \d+ ohne die Person beschnitten/);
  await next.click();
  await next.click();
  await next.click();
  await next.click();
  await next.click();
  await expect(page.getByTestId("preview").locator("svg").first()).toBeVisible();
  await next.click();
  const textStep = page.getByRole("button", { name: /\d\. Texte/ });
  if (await textStep.count()) await textStep.click();
  await page.getByRole("button", { name: "Buch anlegen", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{12,}$/);
  await expect(page.getByTestId("photo-count")).toBeVisible();
  // Fotoleiste markiert, was die Automatik meidet oder beschneidet.
  await expect(page.getByText("gesperrt", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Zuschnitt", { exact: true }).first()).toBeVisible();

  const id = page.url().split("/").at(-1)!;
  const { book } = await load(page, id);
  const used = Object.values(book.assets);
  expect(used.length).toBeGreaterThan(10);
  expect(used.every((a) => !a.avoid || a.avoid.keep)).toBe(true);
  expect(used.some((a) => a.avoid)).toBe(true);
  expect(preflight(book, () => null).filter((i) => i.code === "blocked")).toEqual([]);

  await page.getByRole("button", { name: "Personen" }).click();
  const person = page.getByRole("button", { name: "Ada sperren" });
  await expect(person).toHaveAttribute("aria-pressed", "true");
  await person.click();
  await expect(person).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => Object.values((await load(page, id)).book.assets).some((a) => a.avoid)).toBe(false);
  expect((await page.request.patch(`/api/projects/${id}`, { data: { blockedPeople: [ada] } })).status()).toBe(200);
  expect(Object.values((await load(page, id)).book.assets).some((a) => a.avoid)).toBe(true);
  expect(bad).toEqual([]);
});

test("Assistent: lehnt unbekannte Schriften ab und legt auf Wunsch ein leeres Buch an", async ({ page }) => {
  const base = { title: "Nein", albumId: "00000009-0000-4000-8000-000000000001", pageCount: 8 };
  await page.goto("/projects/new");
  await page.getByRole("button", { name: /50 Medien/ }).click();
  await page.getByRole("button", { name: "Leeres Buch anlegen" }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{12,}$/);
  const { book } = await load(page, page.url().split("/").at(-1)!);
  expect(book.pages.every((p) => !p.elements.length)).toBe(true);
  const r = await page.request.post("/api/projects", { data: { ...base, print: book.print, design: { style: "kueste", titleFont: "Gibt es nicht", setup: { cover: { design: "simple" } } } } });
  expect(r.status()).toBe(422);
});
