import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nanoid } from "nanoid";
import { signIn } from "./accounts";
import { decryptSecret, encryptSecret } from "./crypto";
import { db } from "./db";
import { newBook, DEFAULT_PRINT } from "./book/presets";
import { REQUIRED_PERMISSIONS } from "./immich/client";
import { ownProject, saveBook } from "./projects";

/** Immich mit gültigen Keys und ihren Besitzern */
let keys: Record<string, string>;
let created: string[][];
let down: boolean;
beforeEach(async () => {
  await db.user.deleteMany();
  keys = {}; created = []; down = false;
  vi.stubEnv("IMMICH_URL", "http://immich");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("http://immich/api", "");
    const h = init.headers as Record<string, string>;
    if (path === "/server/version") return Response.json({ major: 4, minor: 0 });
    if (down) return Response.json({}, { status: 500 });
    if (path === "/api-keys" && h.authorization) {
      created.push(JSON.parse(String(init.body)).permissions);
      const secret = `key-${created.length}`;
      keys[secret] = h.authorization.replace("Bearer sitzung-", "");
      return Response.json({ secret });
    }
    const id = keys[h["x-api-key"]];
    if (!id) return Response.json({}, { status: 401 });
    return Response.json(path === "/users/me" ? { id, name: id } : { permissions: [...REQUIRED_PERMISSIONS] });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const as = (id: string, name = id, admin = false) => ({ token: `sitzung-${id}`, id, name, admin });
async function old(username: string, key?: string) {
  const u = await db.user.create({ data: { username, role: "ADMIN" } });
  return key ? db.user.update({ where: { id: u.id }, data: { immichKeyEnc: encryptSecret(key, u.id) } }) : u;
}

describe("Anmeldung über Immich", () => {
  it("legt ein Konto mit eigenem Key an und nutzt beides wieder", async () => {
    const a = await signIn(as("eva", "Eva", true));
    expect(a).toMatchObject({ immichId: "eva", username: "Eva", role: "ADMIN" });
    expect(decryptSecret(a.immichKeyEnc!, a.id)).toBe("key-1");
    expect(created).toEqual([[...REQUIRED_PERMISSIONS]]);
    const again = await signIn(as("eva", "Eva M."));
    expect(again).toMatchObject({ id: a.id, username: "Eva M.", role: "USER" });
    expect(created).toHaveLength(1);
  });
  it("trennt Nutzer gleichen Namens", async () => {
    expect((await signIn(as("1", "Eva"))).id).not.toBe((await signIn(as("2", "Eva"))).id);
  });
  it("ersetzt einen in Immich gelöschten Key", async () => {
    const a = await signIn(as("eva"));
    delete keys["key-1"];
    const b = await signIn(as("eva"));
    expect(decryptSecret(b.immichKeyEnc!, a.id)).toBe("key-2");
  });
  it("übernimmt alte Konten anhand ihres Keys, fremde nicht", async () => {
    keys = { "alt-eva": "eva", "alt-otto": "otto" };
    await old("defekt", "unbekannt");
    const otto = await old("otto", "alt-otto");
    const eva = await old("eva", "alt-eva");
    expect((await signIn(as("eva"))).id).toBe(eva.id);
    expect((await signIn(as("neu"))).id).not.toBe(otto.id);
    expect(await db.user.count()).toBe(4);
  });
  it("verbindet das angemeldete alte Konto auch ohne passenden Key", async () => {
    keys = { fremd: "otto" };
    const alt = await old("eva", "fremd");
    const u = await signIn(as("eva"), alt);
    expect(u.id).toBe(alt.id);
    expect(keys[decryptSecret(u.immichKeyEnc!, u.id)]).toBe("eva");
  });
  it("legt bei gestörtem Immich kein zweites Konto an", async () => {
    await old("eva", "alt-eva");
    down = true;
    await expect(signIn(as("eva"))).rejects.toThrow(/Fehler 500/);
    expect(await db.user.count()).toBe(1);
  });
});

describe("Projektzugriff", () => {
  it("verbirgt fremde Projekte und erkennt Schreibkonflikte", async () => {
    const a = await signIn(as("aaa"));
    const b = await signIn(as("bbb"));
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
