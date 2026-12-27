import { beforeEach, describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import { authenticate, createFirstAdmin, createUser } from "./accounts";
import { decryptSecret, encryptSecret } from "./crypto";
import { db } from "./db";
import { newBook, DEFAULT_PRINT } from "./book/presets";
import { ownProject, saveBook } from "./projects";

beforeEach(async () => { await db.user.deleteMany(); });
const pw = "ein-langes-passwort";

describe("Konten", () => {
  it("macht nur den ersten Nutzer zum Admin", async () => {
    expect((await createFirstAdmin({ username: "Eva", password: pw }))?.role).toBe("ADMIN");
    expect(await createFirstAdmin({ username: "otto", password: pw })).toBeNull();
    expect((await createUser({ username: "otto", password: pw }))?.role).toBe("USER");
    expect(await createUser({ username: "OTTO", password: pw })).toBeNull();
  });
  it("prüft Passwörter und sperrt nach vielen Fehlversuchen", async () => {
    await createFirstAdmin({ username: "eva", password: pw });
    expect(await authenticate("EVA", pw)).toMatchObject({ username: "eva" });
    for (let i = 0; i < 8; i++) expect(await authenticate("eva", "falsch")).toBeNull();
    expect(await authenticate("eva", pw)).toBe("blocked");
    expect(await authenticate("niemand", pw)).toBeNull();
  });
  it("lehnt kurze Passwörter ab", async () => {
    await expect(createUser({ username: "eva", password: "kurz" })).rejects.toThrow(/10 Zeichen/);
  });
});

describe("Projektzugriff", () => {
  it("verbirgt fremde Projekte und erkennt Schreibkonflikte", async () => {
    const a = (await createUser({ username: "aaa", password: pw }))!;
    const b = (await createUser({ username: "bbb", password: pw }))!;
    const book = newBook(DEFAULT_PRINT, 2, () => nanoid(8));
    const p = await db.project.create({ data: { ownerId: a.id, title: "x", document: JSON.stringify(book) } });
    await expect(ownProject(b, p.id)).rejects.toMatchObject({ status: 404 });
    expect(await saveBook(b, p.id, 1, book)).toBeNull();
    expect(await saveBook(a, p.id, 1, book)).toBe(2);
    expect(await saveBook(a, p.id, 1, book)).toBeNull();
  });
});

it("bindet verschlüsselte Keys an ihren Nutzer", () => {
  const sealed = encryptSecret("geheim", "nutzer-1");
  expect(sealed).not.toContain("geheim");
  expect(decryptSecret(sealed, "nutzer-1")).toBe("geheim");
  expect(() => decryptSecret(sealed, "nutzer-2")).toThrow();
});
