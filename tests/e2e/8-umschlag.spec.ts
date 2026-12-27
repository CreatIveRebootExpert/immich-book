import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { close, inspect } from "../check-pdf";
import { createBook, difference, exportPdf, gs, KEY, load, login, open, photoEl, photoId, put, saved, shotPage, SMALL, textEl, watch } from "./helpers";

const ICC = process.env.TEST_ICC || "/Library/ColorSync/Profiles/ISOcoated_v2_300_eci.icc";

test("Vorlage der Druckerei: Umschlag mit Buchrücken, Innenteil und CMYK-PDF", async ({ browser }) => {
  test.skip(!existsSync(ICC), "Kein CMYK-Profil auf diesem Rechner");
  const page = await (await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1000 }, baseURL: "http://localhost:3101" })).newPage();
  const bad = watch(page);
  await login(page);
  await page.request.put("/api/immich/key", { data: { key: KEY } });
  await page.request.post("/api/icc", { multipart: { file: { name: "p.icc", mimeType: "application/octet-stream", buffer: readFileSync(ICC) } }, headers: { origin: "http://localhost:3101" } });
  const id = await createBook(page, { title: "Hardcover", pages: 6 });
  const { photos } = await (await page.request.get(`/api/albums/${SMALL}`)).json();
  await put(page, id, (b) => { for (const p of photos) b.assets[p.id] = p; b.pages[0].elements = [photoEl("p", photoId(2), [20, 20, 170, 100]), textEl("t", "Titel", [30, 140, 150, 20])]; b.pages[0].background = { type: "color", color: "#1f2a3c" }; b.pages[5].elements = [textEl("u", "Ende", [30, 140, 150, 20])]; });
  await open(page, id);

  await page.getByRole("button", { name: "Druck", exact: true }).click();
  await page.getByLabel("Vorlage der Druckerei").selectOption({ label: "WirmachenDruck: Hardcover A4 hoch, gerader Rücken" });
  await expect(page.getByText("Für diese Vorlage fehlt das Farbprofil")).toHaveCount(0);
  await page.getByRole("button", { name: "Übernehmen und prüfen" }).click();
  await expect(page.locator('[data-code="spine"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Druck", exact: true }).click();
  await page.getByLabel(/Bundstärke/).fill("12");
  await page.getByLabel("Text auf dem Buchrücken").fill("Japan 2025");
  await page.getByRole("button", { name: "Übernehmen und prüfen" }).click();
  await expect(page.getByTestId("issues")).toBeAttached();
  await expect(page.locator('[data-code="spine"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await saved(page);
  await expect(page.locator("[data-spine]").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Umschlag" })).toBeVisible();
  const { book } = await load(page, id);
  expect(book.pages).toHaveLength(8);
  expect(book.print).toMatchObject({ width: 210, height: 297, colorMode: "cmyk", cover: { width: 215, height: 302, spine: 12 } });
  expect(book.print.iccProfileId).toBeTruthy();

  const info = await inspect(await exportPdf(page, id));
  expect(info.pages).toHaveLength(7);
  const [cover, first] = info.pages;
  for (const [got, want] of [[cover.media.w, 472], [cover.media.h, 332], [cover.trim.w, 442], [cover.trim.h, 302], [cover.trim.x, 15], [first.media.w, 216], [first.media.h, 303], [first.trim.w, 210], [first.trim.x, 3]]) expect(close(got, want), `${got} statt ${want}`).toBe(true);
  expect(Object.keys(info.spaces).filter((s) => /RGB|ICC3|Lab/.test(s))).toEqual([]);

  // Farbvergleich in sRGB: Titelseite im Editor gegen die rechte Hälfte des Umschlagbogens
  await put(page, id, (b) => { b.print.colorMode = "srgb"; });
  const pdf = await exportPdf(page, id, { layout: "pages", marks: false, part: "cover" } as never);
  expect((await inspect(pdf)).pages).toHaveLength(1);
  const png = gs(pdf, ["-sDEVICE=png16m", "-r254", "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4", "-dUseTrimBox"], "png", 1);
  const front = await sharp(png).extract({ left: 2270, top: 0, width: 2150, height: 3020 }).png().toBuffer();
  await open(page, id);
  const d = await difference(await shotPage(page, 0), front);
  expect(d.mean).toBeLessThan(3);
  expect(d.off).toBeLessThan(0.01);
  const spine = await sharp(png).extract({ left: 2160, top: 100, width: 100, height: 100 }).removeAlpha().raw().toBuffer();
  expect([...spine.subarray(0, 3)]).toEqual([0x1f, 0x2a, 0x3c]);
  const middle = await sharp(await sharp(png).extract({ left: 2150, top: 1200, width: 120, height: 620 }).png().toBuffer()).greyscale().stats();
  expect(middle.channels[0].stdev, "Rückentext ist gedruckt und hebt sich vom dunklen Grund ab").toBeGreaterThan(20);
  expect(bad).toEqual([]);
});
