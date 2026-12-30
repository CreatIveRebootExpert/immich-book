import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import path from "node:path";
import sharp from "sharp";
import { inspect } from "../check-pdf";
import { connect } from "../mcp-client";
import { CLAUDE_KEY, createBook, load, login, open, put, saved, SMALL, textEl, watch } from "./helpers";

const BASE = "http://localhost:3101";
const NAMES = /\b(Ada|Bruno|Cleo)\b/;
async function agent(page: Page, canWrite = true, who: "admin" | "second" = "admin") {
  await login(page, who);
  const r = await page.request.post("/api/tokens", { data: { name: "Testagent", canWrite, days: 1 } });
  expect(r.status()).toBe(201);
  const { token, id } = (await r.json()) as { token: string; id: string };
  return { ...(await connect(BASE, token)), token, tokenId: id };
}

test("M8: Agent legt ein Buch an, gestaltet, prüft und exportiert es", async ({ page }) => {
  test.setTimeout(90_000);
  const a = await agent(page);
  const { alben } = await a.call("list_albums");
  expect(alben.map((x: { album: string }) => x.album)).toContain(SMALL);
  const { book, revision } = await a.call("create_book", { title: "Vom Agenten", album: SMALL, page_count: 8 });
  const { gesamt, fotos } = await a.call("list_photos", { book });
  expect(gesamt).toBe(48);
  expect(fotos).toHaveLength(48);
  const options = await a.call("list_design_options");
  const f = fotos.map((x: { id: string }) => x.id);
  let r = await a.call("fill_pages", { book, revision, pages: [
    { page: 1, photos: [f[0]], title: "Ein Sommer", background: options.hintergruende[1].id },
    { page: 2, photos: f.slice(1, 4) }, { page: 3, photos: f.slice(4, 8) },
  ] });
  expect(r.geaenderte_seiten).toEqual([1, 2, 3]);
  expect(r.hinweise.filter((h: { meldung: string }) => /Abstand|Sicherheit/.test(h.meldung))).toEqual([]);
  expect(await a.error("fill_pages", { book, revision: r.revision, pages: [{ page: 4, photos: [f[0]] }] })).toContain("liegt schon auf Seite 1");
  expect(await a.error("fill_pages", { book, revision: r.revision, pages: [{ page: 4, photos: ["f0000000000"] }] })).toContain("gibt es im Album nicht");
  r = await a.call("auto_layout", { book, revision: r.revision, from: 4, to: 8 });
  expect(r.geaenderte_seiten).toEqual([4, 5, 6, 7, 8]);
  const seite = await a.call("read_page", { book, page: 1 });
  const text = seite.elemente.find((e: { type: string }) => e.type === "text"), photo = seite.elemente.find((e: { type: string }) => e.type === "photo");
  r = await a.call("edit_elements", { book, revision: r.revision, change: [{ page: 1, id: text.id, set: { text: "Größe am Meer", font: "Inter", bold: true } }, { page: 1, id: photo.id, set: { effects: { sepia: 0.6 } } }] });
  const now = (await load(page, book)).book.pages[0].elements;
  expect(now.find((e) => e.id === text.id)).toMatchObject({ text: "Größe am Meer", font: "Inter", bold: true, x: text.x, sizePt: text.sizePt });
  expect(now.find((e) => e.id === photo.id)).toMatchObject({ effects: { sepia: 0.6, blur: 0 }, x: photo.x, crop: photo.crop });
  r = await a.call("set_background", { book, revision: r.revision, pages: "all", background: { type: "color", color: "#eeeeee" } });
  expect(await a.error("change_pages", { book, revision: r.revision, change: { action: "remove", pages: [8] } })).toContain("7 Seiten");
  // Verkleinern lässt den Titel in den Sicherheitsabstand rutschen. Die Antwort nennt es, der Agent rückt ihn zurück.
  r = await a.call("set_print", { book, revision: r.revision, settings: { width: 200, height: 200 } });
  const [hint] = r.hinweise.filter((h: { stufe: string }) => h.stufe === "Fehler");
  expect(hint).toMatchObject({ seite: 1, element: text.id });
  r = await a.call("edit_elements", { book, revision: r.revision, change: [{ page: 1, id: text.id, set: { x: 12, w: 170, y: 170, h: 20 } }] });
  expect((await a.call("check_book", { book })).fehler).toBe(0);
  await a.call("start_export", { book, revision: r.revision });
  let job: { status: string; link?: string; meldung?: string } = { status: "" };
  await expect.poll(async () => (job = (await a.call("export_status", { book })).exporte[0]).status, { timeout: 60_000, intervals: [500] }).toBe("DONE");
  const pdf = await page.request.get(job.link!);
  const info = await inspect(await pdf.body());
  expect(info.pages).toHaveLength(8);
  expect(info.pages[0].trim.w).toBeCloseTo(200, 0);
  // Das Token allein öffnet das PDF nicht, denn es enthält Bilder.
  expect((await fetch(job.link!, { headers: { authorization: `Bearer ${a.token}` }, redirect: "manual" })).status).toBe(401);
});

test("M8: ungültige, abgelaufene und widerrufene Token; nur lesen; fremde Bücher; fremde Herkunft", async ({ page, browser }) => {
  const send = (token?: string, extra: Record<string, string> = {}) => fetch(`${BASE}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const a = await agent(page, false);
  expect((await send(a.token)).status).toBe(200);
  expect((await send()).status).toBe(401);
  expect((await send(`${a.token.slice(0, -1)}${a.token.endsWith("A") ? "B" : "A"}`)).status).toBe(401);
  expect((await send(a.token, { origin: "https://fremd.example" })).status).toBe(403);
  expect((await fetch(`${BASE}/api/mcp`, { headers: { authorization: `Bearer ${a.token}` } })).status).toBe(405);
  // Die Browser-Sitzung allein genügt nicht, und das Token öffnet keine anderen Routen.
  expect((await page.request.post("/api/mcp", { data: {} })).status()).toBe(401);
  expect((await fetch(`${BASE}/api/albums`, { headers: { authorization: `Bearer ${a.token}` } })).status).toBe(401);

  const mine = await createBook(page, { title: "Nur lesen" });
  const before = await load(page, mine);
  const tools = (await a.client.listTools()).tools;
  expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  expect(tools.map((t) => t.name)).toContain("read_book");
  for (const [name, args] of [["fill_pages", { book: mine, revision: 1, pages: [{ page: 1, photos: [] }] }], ["auto_layout", { book: mine, revision: 1 }], ["create_book", { title: "x", album: SMALL, page_count: 4 }], ["start_export", { book: mine, revision: 1 }]] as const)
    expect((await a.raw(name, args).catch(() => ({ isError: true }))).isError, name).toBe(true);
  expect(await load(page, mine)).toEqual(before);

  const other = await (await browser.newContext()).newPage();
  const b = await agent(other, true, "second");
  for (const [name, args] of [["read_book", {}], ["read_page", { page: 1 }], ["list_photos", {}], ["view_page", { page: 1 }], ["check_book", {}], ["list_versions", {}], ["export_status", {}], ["auto_layout", { revision: 1 }], ["save_version", { name: "x" }], ["start_export", { revision: 1 }]] as const)
    expect(await b.error(name, { book: mine, ...args }), name).toMatch(/nicht gefunden/i);
  expect(JSON.stringify(await b.call("list_books"))).not.toContain(mine);
  // Fremde Token lassen sich auch nicht widerrufen.
  expect((await other.request.delete(`/api/tokens/${a.tokenId}`)).status()).toBe(404);

  const db = new PrismaClient({ datasourceUrl: `file:${path.resolve("data/e2e/e2e.db")}` });
  await db.accessToken.update({ where: { id: a.tokenId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect(JSON.stringify(await db.accessToken.findMany())).not.toContain(a.token);
  await db.$disconnect();
  expect((await send(a.token)).status).toBe(401);
  expect((await send(b.token)).status).toBe(200);
  expect((await other.request.delete(`/api/tokens/${b.tokenId}`)).status()).toBe(200);
  expect((await send(b.token)).status).toBe(401);
});

test("M8: ohne Freigabe enthält keine Antwort Bilder, Namen, Dateinamen oder Immich-IDs; mit Freigabe schon", async ({ page }) => {
  const a = await agent(page);
  const book = await createBook(page, { title: "Sommer mit Ada", pages: 6 });
  let { revision } = await a.call("read_book", { book });
  ({ revision } = await a.call("auto_layout", { book, revision }));
  await put(page, book, (b) => { b.pages[1].elements.push(textEl("n", "Bruno und Cleo am Hafen", [20, 20, 80, 20])); });
  revision++;
  await a.call("save_version", { book, name: "Stand vor Reise" });
  await page.request.post(`/api/projects/${book}/versions`, { data: { reason: "Für Cleo" } });
  const f = (await a.call("list_photos", { book })).fotos[0].id;
  await a.call("list_albums");
  // Parallel laufende Tests geben Namen in ihren eigenen Büchern frei, aus der Liste zählt deshalb nur dieses Buch.
  const own = (await a.call("list_books")).buecher.filter((b: { book: string }) => b.book === book);
  expect(own).toHaveLength(1);
  a.log.splice(-1, 1, JSON.stringify(own));
  await a.call("read_book", { book });
  for (let p = 1; p <= 6; p++) await a.call("read_page", { book, page: p });
  await a.call("search_photos", { book, query: "hafen" }); await a.call("search_photos", { book, similar_to: f });
  await a.call("check_book", { book }); await a.call("list_versions", { book }); await a.call("export_status", { book }); await a.call("list_design_options");
  expect(await a.error("view_page", { book, page: 1 })).toContain("Freigaben");
  expect(await a.error("view_photos", { book, photos: [f] })).toContain("Freigaben");
  expect(await a.error("edit_elements", { book, revision, change: [{ page: 2, id: "n", set: { text: "[Person] am Hafen" } }] })).toContain("verborgenen Namen");
  const all = a.log.join("\n");
  expect(all).toContain("[Person] und [Person] am Hafen");
  expect(all).toContain("Husum");
  expect(all).not.toMatch(NAMES);
  expect(all).not.toMatch(/"type":"image"|base64|IMG_|\.JPG|\.HEIC|mock-key|mock-claude/i);
  expect(all.replaceAll(/00000009-0000-4000-8000-\d{12}/g, "")).not.toMatch(/0000-4000-8000/);

  await open(page, book);
  await page.getByRole("button", { name: "Freigaben" }).click();
  for (const n of [/Personennamen/, /Fotos mitsenden/]) { await page.getByRole("checkbox", { name: n }).click(); await expect(page.getByRole("checkbox", { name: n })).toBeChecked(); }
  expect(JSON.stringify(await a.call("read_page", { book, page: 2 }))).toContain("Bruno und Cleo");
  for (const [args, ratio] of [[{ page: 2 }, 1], [{ page: 2, spread: true }, 2]] as const) {
    const [img] = (await a.raw("view_page", { book, ...args })).content;
    expect(img.type).toBe("image");
    const meta = await sharp(Buffer.from(img.data!, "base64")).metadata();
    expect(meta.width! / meta.height!).toBeCloseTo(ratio, 1);
    expect((await sharp(Buffer.from(img.data!, "base64")).stats()).entropy).toBeGreaterThan(2);
  }
  const photos = (await a.raw("view_photos", { book, photos: [f] })).content;
  expect(photos.map((p) => p.type)).toEqual(["text", "image"]);
  expect((await sharp(Buffer.from(photos[1].data!, "base64")).metadata()).exif).toBeUndefined();
});

test("M8: Seitenzahlen folgen bei eigenem Umschlag dem Editor", async ({ page }) => {
  const a = await agent(page);
  const { druckvorlagen } = await a.call("list_design_options");
  const { cover } = druckvorlagen[0].settings;
  const made = await a.call("create_book", { title: "Mit Umschlag", album: SMALL, page_count: 8, print: { cover: { ...cover, spine: 12 } } });
  const { book } = made;
  expect(made).toMatchObject({ seiten: 8, umschlag: ["titel", "rueckseite"] });
  const add = (p: number | string, text: string) => ({ page: p, type: "text", x: 30, y: 30, w: 80, h: 20, text });
  const r = await a.call("edit_elements", { book, revision: made.revision, add: [add(1, "Innen"), add("titel", "Außen")] });
  expect(r.geaenderte_seiten).toEqual(["titel", 1]);
  expect(r.neu.map((x: { seite: unknown }) => x.seite)).toEqual(["titel", 1]);
  expect((await a.call("read_book", { book })).seiten.map((s: { seite: unknown }) => s.seite)).toEqual(["titel", "rueckseite", 1, 2, 3, 4, 5, 6, 7, 8]);
  expect((await a.call("read_page", { book, page: 1 })).elemente[0].text).toBe("Innen");
  expect((await a.call("check_book", { book })).meldungen.map((m: { seite?: unknown }) => m.seite)).toContain(8);
  expect(await a.error("read_page", { book, page: 9 })).toContain("8 Innenseiten");
  await open(page, book);
  await expect(page.locator('[data-page="0"]').getByText("Außen")).toBeVisible();
  await page.getByRole("button", { name: "Seite 1", exact: true }).click();
  await expect(page.locator('[data-page="2"]').getByText("Innen")).toBeVisible();
});

test("M8: gesperrte Seiten, Revisionen und Zwischenstand", async ({ page }) => {
  const a = await agent(page);
  const book = await createBook(page, { title: "Gesperrt", pages: 6 });
  await put(page, book, (b) => { b.pages[2].locked = true; b.pages[2].elements = [textEl("fest", "Bleibt", [30, 30, 80, 20])]; b.pages[0].elements = [textEl("t", "Anfang", [30, 30, 80, 20])]; });
  const start = await load(page, book);
  const revision = start.revision;
  for (const [name, args] of [
    ["fill_pages", { pages: [{ page: 3, photos: [] }] }], ["edit_elements", { change: [{ page: 3, id: "fest", set: { text: "Neu" } }] }], ["set_background", { pages: [3], background: { type: "color", color: "#000000" } }],
    ["change_pages", { change: { action: "remove", pages: [1, 2] } }], ["change_pages", { change: { action: "add", count: 2, after: 0 } }], ["change_pages", { change: { action: "move", page: 1, to: 5 } }], ["set_print", { settings: { width: 150 } }],
  ] as const) expect(await a.error(name, { book, revision, ...args }), name).toContain("gesperrt");
  expect(await a.error("auto_layout", { book, revision: revision - 1 })).toContain(`Revision ${revision}`);
  expect(await load(page, book)).toEqual(start);
  expect((await a.call("list_versions", { book })).versionen).toEqual([]);

  let r = await a.call("auto_layout", { book, revision });
  expect(r.geaenderte_seiten).not.toContain(3);
  r = await a.call("set_background", { book, revision: r.revision, pages: "all", background: { type: "color", color: "#102030" } });
  expect((await load(page, book)).book.pages[2]).toEqual(start.book.pages[2]);
  const { versionen } = await a.call("list_versions", { book });
  expect(versionen).toHaveLength(1);
  expect(versionen[0]).toMatchObject({ name: "Vor Änderungen durch Testagent", vom_agenten: true });
  await a.call("restore_version", { book, revision: r.revision, version: versionen[0].version });
  expect((await load(page, book)).book).toEqual(start.book);
  expect((await a.call("list_versions", { book })).versionen).toHaveLength(2);
});

test("M8: offener Editor übernimmt den Stand des Agenten oder meldet einen Konflikt", async ({ page }) => {
  const a = await agent(page);
  const bad = watch(page, /409/);
  const book = await createBook(page, { title: "Offen", pages: 4 });
  await put(page, book, (b) => { b.pages[0].elements = [textEl("t", "Vorher", [30, 30, 120, 20])]; });
  await open(page, book);
  let { revision } = await a.call("read_book", { book });
  ({ revision } = await a.call("edit_elements", { book, revision, change: [{ page: 1, id: "t", set: { text: "Vom Agenten" } }] }));
  await expect(page.locator('[data-page="0"]').getByText("Vom Agenten")).toBeVisible({ timeout: 12_000 });
  await saved(page);
  expect((await load(page, book)).revision).toBe(revision);
  // Der Agent speichert, bevor der Editor nachfragt, und der Mensch ändert gleichzeitig.
  await page.route(/since=/, (route) => route.abort());
  await a.call("edit_elements", { book, revision, change: [{ page: 1, id: "t", set: { text: "Zweite Änderung" } }] });
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByText("Das Buch wurde woanders geändert")).toBeVisible();
  await page.getByRole("button", { name: "Gespeicherten Stand laden" }).click();
  await expect(page.locator('[data-page="0"]').getByText("Zweite Änderung")).toBeVisible();
  expect(bad.filter((b) => !/since=|ERR_FAILED/.test(b))).toEqual([]);
});

test("M8: Anthropic-Schlüssel ist eine Option; Zugang in den Einstellungen anlegen und widerrufen", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (r) => { if (/json|html|text/.test(r.headers()["content-type"] ?? "")) bodies.push(await r.text().catch(() => "")); });
  await login(page, "second");
  await page.request.delete("/api/anthropic/key");
  const book = await createBook(page, { title: "Ohne Schlüssel", pages: 4 });
  const { revision } = await load(page, book);
  const claude = page.getByRole("heading", { name: "Mit Claude" });
  const look = async (visible: boolean) => {
    await open(page, book);
    await page.getByRole("button", { name: "Anordnen" }).click();
    await expect(page.getByRole("button", { name: "Ganzes Buch anordnen" })).toBeVisible();
    await expect(claude).toHaveCount(visible ? 1 : 0);
    for (const u of ["estimate", "run"]) if (!visible) expect((await page.request.post(`/api/projects/${book}/ai/${u}`, { data: { mode: "book", page: 0, revision } })).status()).toBe(422);
  };
  await look(false);
  expect((await page.request.patch("/api/anthropic/key", { data: { enabled: true } })).status()).toBe(422);
  await page.goto("/settings");
  const field = page.getByLabel("Anthropic-Schlüssel");
  await field.fill("falscher-schluessel");
  await page.getByRole("button", { name: "Schlüssel hinterlegen" }).click();
  await expect(page.getByText("Anthropic lehnt den Schlüssel ab")).toBeVisible();
  await field.fill(CLAUDE_KEY);
  await page.getByRole("button", { name: "Schlüssel hinterlegen" }).click();
  const toggle = page.getByRole("checkbox", { name: /Anordnung mit Claude/ });
  await expect(toggle).toBeChecked();
  await look(true);
  await page.goto("/settings");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await look(false);
  await page.goto("/settings");
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.getByRole("button", { name: "Schlüssel löschen" }).click();
  await expect(toggle).toHaveCount(0);
  await look(false);
  expect(bodies.some((b) => b.includes(CLAUDE_KEY))).toBe(false);

  await page.goto("/settings");
  await page.getByLabel("Name des Zugangs").fill("Mein Agent");
  await page.getByLabel("Rechte").selectOption("read");
  await page.getByRole("button", { name: "Zugang erstellen" }).click();
  const command = (await page.getByTestId("access-command").textContent())!;
  expect(command).toContain(`claude mcp add --transport http fotobuch ${BASE}/api/mcp`);
  const token = /Bearer ([^"]+)"/.exec(command)![1];
  const a = await connect(BASE, token);
  expect((await a.call("list_books")).buecher.length).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByTestId("access-list")).toContainText("nur lesen");
  expect(await page.content()).not.toContain(token);
  await page.getByRole("button", { name: "Mein Agent widerrufen" }).click();
  await expect(page.getByRole("button", { name: "Mein Agent widerrufen" })).toHaveCount(0);
  await expect(a.call("list_books")).rejects.toThrow();
});
