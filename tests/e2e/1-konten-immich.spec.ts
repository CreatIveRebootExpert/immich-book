import { expect, test } from "@playwright/test";
import { accounts, createBook, KEY, login, watch } from "./helpers";

test("M0: erster Nutzer wird Admin, legt weitere an; fremde Bücher ergeben 404", async ({ page, browser }) => {
  const bad = watch(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await login(page);
  await page.goto("/settings");
  await page.getByLabel("Benutzername").fill(accounts.second.username);
  await page.getByLabel(/Passwort/).fill(accounts.second.password);
  await page.getByRole("button", { name: "Nutzer anlegen" }).click();
  await expect(page.getByText(accounts.second.username).first()).toBeVisible();
  const id = await createBook(page, { title: "Nur für A" });

  const b = await (await browser.newContext()).newPage();
  await b.goto("/setup");
  await expect(b).toHaveURL(/\/login$/);
  expect((await b.request.get(`/api/projects/${id}`)).status()).toBe(401);
  await login(b, "second");
  await expect(b.getByRole("button", { name: "Nutzer anlegen" })).toHaveCount(0);
  for (const [m, u] of [["get", ""], ["put", ""], ["patch", ""], ["delete", ""], ["get", "/versions"], ["post", "/versions"], ["get", "/exports"], ["post", "/exports"], ["post", "/assets"], ["post", "/ai/estimate"], ["post", "/ai/run"], ["get", "/exports/x/file"]] as const)
    expect((await b.request[m](`/api/projects/${id}${u}`, m === "get" ? {} : { data: {} })).status(), `${m} ${u}`).toBe(404);
  expect((await b.goto(`/projects/${id}`))!.status()).toBe(404);
  expect((await page.request.get(`/api/projects/${id}`)).status()).toBe(200);
  expect(bad).toEqual([]);
});

test("M1: Key-Fehler sind verständlich, der Key bleibt auf dem Server", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (r) => { if (/json|html|text/.test(r.headers()["content-type"] ?? "")) bodies.push(await r.text().catch(() => "")); });
  await login(page);
  await page.goto("/settings");
  const key = page.getByLabel("API-Key");
  const go = page.getByRole("button", { name: "Prüfen und speichern" });
  await key.fill("ungueltiger-key");
  await go.click();
  await expect(page.getByText("lehnt den API-Key ab")).toBeVisible();
  await key.fill("mock-limited");
  await go.click();
  await expect(page.getByText("Dem API-Key fehlen Rechte: asset.read")).toBeVisible();
  await key.fill(KEY);
  await go.click();
  await expect(page.getByText("Testkonto")).toBeVisible();
  const id = await createBook(page, { title: "Metadaten" });
  await page.goto(`/projects/${id}`);
  await expect(page.getByTestId("photo-count")).toHaveText("48 von 48 Fotos");
  await page.getByRole("button", { name: "Details zu IMG_0006.JPG" }).click();
  if (process.env.MOCK_ML === "0") await expect(page.locator("[data-face]")).toHaveCount(0);
  else {
    await expect(page.locator("[data-face]")).toHaveCount(2);
    // Foto 6 ist gedreht: Der Rahmen muss auf dem gezeichneten Gesicht sitzen.
    const r = await page.locator("[data-face]").first().evaluate((n) => ["x", "y", "width", "height"].map((a) => Number(n.getAttribute(a))));
    expect(r[0] + r[2] / 2).toBeCloseTo(0.3, 2);
    expect(r[1] + r[3] / 2).toBeCloseTo(0.42, 2);
  }
  await expect(page.getByText("Husum, Deutschland")).toBeVisible();
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByLabel("Fotos suchen").fill("gesicht");
  if (process.env.MOCK_ML === "0") await expect(page.getByRole("button", { name: "Motiv" })).toHaveCount(0);
  else {
    await page.getByRole("button", { name: "Motiv" }).click();
    await expect(page.getByText("Treffer für")).toBeVisible();
  }
  expect(bodies.length).toBeGreaterThan(3);
  expect(bodies.some((b) => b.includes(KEY))).toBe(false);
});
