import { expect, test } from "@playwright/test";
import { createBook, KEY, LARGE, load, login, open } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
});

test("M3: 60 Seiten mit 200 Fotos bleiben flüssig", async ({ page }) => {
  const id = await createBook(page, { title: "Groß", pages: 60, album: LARGE });
  await open(page, id);
  await expect(page.getByTestId("photo-count")).toHaveText("200 von 200 Fotos");
  await page.getByRole("button", { name: "Anordnen" }).click();
  await page.getByRole("button", { name: "Ganzes Buch anordnen" }).click();
  await page.getByRole("button", { name: "Übernehmen", exact: true }).click({ timeout: 60_000 });
  await page.keyboard.press("PageDown");
  await expect.poll(async () => (await load(page, id)).book.pages.filter((p) => p.elements.length).length, { timeout: 15_000 }).toBe(60);
  await page.waitForLoadState("networkidle");
  const box = (await page.locator('[data-page="1"] [data-el] image').first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const times = await page.evaluate(async ({ x, y }) => {
    const target = document.querySelector('svg[role="application"]')!;
    const out: number[] = [];
    for (let i = 0; i < 80; i++) {
      const t = performance.now();
      target.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x + i * 1.5, clientY: y + i, pointerId: 1 }));
      // Bis zum fertigen Bild: nächster Frame und danach leere Aufgabenliste
      await new Promise<void>((done) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => done(); c.port2.postMessage(0); }));
      out.push(performance.now() - t);
    }
    return out.sort((a, b) => a - b);
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await page.mouse.up();
  const [median, p95] = [times[40], times[76]];
  console.log(`Ziehschritt: Median ${median.toFixed(1)} ms, 95 % unter ${p95.toFixed(1)} ms, Maximum ${times[79].toFixed(1)} ms`);
  expect(p95).toBeLessThan(50);
});
