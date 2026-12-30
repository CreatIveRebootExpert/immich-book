import { expect, test } from "@playwright/test";
import { accounts, createBook, KEY, login, watch } from "./helpers";

test("M0: Anmeldung über Immich legt Konten an; fremde Bücher ergeben 404", async ({ page, browser }) => {
  const bad = watch(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await login(page);
  const id = await createBook(page, { title: "Nur für A" });

  const b = await (await browser.newContext()).newPage();
  expect((await b.request.get(`/api/projects/${id}`)).status()).toBe(401);
  await login(b, "second");
  await b.goto("/settings");
  await expect(b.getByRole("heading", { name: "Nutzer" })).toHaveCount(0);
  await page.goto("/settings");
  await expect(page.getByRole("listitem").filter({ hasText: accounts.second.name })).toBeVisible();
  for (const [m, u] of [["get", ""], ["put", ""], ["patch", ""], ["delete", ""], ["get", "/versions"], ["post", "/versions"], ["get", "/exports"], ["post", "/exports"], ["post", "/assets"], ["post", "/ai/estimate"], ["post", "/ai/run"], ["get", "/exports/x/file"]] as const)
    expect((await b.request[m](`/api/projects/${id}${u}`, m === "get" ? {} : { data: {} })).status(), `${m} ${u}`).toBe(404);
  expect((await b.goto(`/projects/${id}`))!.status()).toBe(404);
  expect((await page.request.get(`/api/projects/${id}`)).status()).toBe(200);
  expect(bad).toEqual([]);
});

test("Abgebrochene, abgelehnte und fremde Anmeldungen führen zu keiner Sitzung", async ({ page }) => {
  const start = async () => { await page.goto("/login"); await page.getByRole("button", { name: "Mit Immich anmelden" }).click(); };
  await start();
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page.getByText("wurde abgebrochen")).toBeVisible();
  await start();
  await page.getByRole("link", { name: "Unbekannt" }).click();
  await expect(page.getByText("nicht angenommen")).toBeVisible();
  await start();
  // Untergeschobene Rückkehr mit fremdem Zustand; danach ist auch der echte Vorgang verbraucht.
  const real = (await page.getByRole("link", { name: accounts.admin.name }).getAttribute("href"))!;
  await page.goto(real.replace(/state=[^&]+/, "state=fremd"));
  await expect(page.getByText("ist abgelaufen")).toBeVisible();
  await page.goto(real);
  await expect(page.getByText("ist abgelaufen")).toBeVisible();
  expect((await page.request.get("/api/projects/x")).status()).toBe(401);
});

test("M1: Der API-Key entsteht bei der Anmeldung und bleibt auf dem Server", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (r) => { if (r.url().startsWith("http://localhost") && /json|html|text/.test(r.headers()["content-type"] ?? "")) bodies.push(await r.text().catch(() => "")); });
  await login(page);
  await page.goto("/settings");
  await expect(page.getByText("Verbunden mit")).toContainText(accounts.admin.name);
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
  expect(bodies.some((b) => KEY.test(b))).toBe(false);
});
