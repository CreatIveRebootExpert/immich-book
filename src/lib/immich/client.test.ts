import { describe, expect, it } from "vitest";
import { ImmichClient, toFace, toPhoto } from "./client";

type Call = { url: string; body: Record<string, unknown> | null };
function fake(handler: (c: Call) => [number, unknown]) {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const call = { url: String(url).replace("http://immich/api", ""), body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(call);
    const [status, body] = handler(call);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { client: new ImmichClient("key", "http://immich", f), calls };
}
const asset = (id: string, extra = {}) => ({ id, type: "IMAGE", originalFileName: `${id}.jpg`, width: 40, height: 30, localDateTime: `2026-01-0${id}`, isFavorite: false, ...extra });

describe("ImmichClient", () => {
  it("liest Alben über alle Cursor-Seiten und zählt Videos getrennt", async () => {
    const { client, calls } = fake(({ body }) => [200, { assets: body?.cursor ? { items: [asset("1"), asset("3", { type: "VIDEO" })], nextPage: null, nextCursor: null } : { items: [asset("2")], nextPage: "2", nextCursor: "abc" } }]);
    const r = await client.albumPhotos("album");
    expect(r.photos.map((p) => p.id)).toEqual(["1", "2"]);
    expect(r.skipped).toBe(1);
    expect(calls[1].body).toMatchObject({ cursor: "abc", filter: { albumIds: { any: ["album"] } } });
  });
  it("liefert Koordinaten nur auf Wunsch und nur gültige", async () => {
    const at = (latitude: number | null, longitude: number | null) => ({ fileCreatedAt: "2026-01-01T07:00:00Z", exifInfo: { latitude, longitude } });
    const items = [asset("1", at(54.4, 9)), asset("2", at(0, 0)), asset("3", at(null, null)), asset("4", at(95, 9))];
    const { client } = fake(() => [200, { assets: { items, nextPage: null, nextCursor: null } }]);
    expect((await client.albumPhotos("album")).photos.some((p) => "gps" in p)).toBe(false);
    expect((await client.albumPhotos("album", true)).photos.map((p) => p.gps)).toEqual([{ lat: 54.4, lon: 9, utc: "2026-01-01T07:00:00Z" }, undefined, undefined, undefined]);
  });
  it("sucht Orte und nimmt nur Kartenstile aus dem Web", async () => {
    const { client, calls } = fake(() => [200, [{ name: "Husum", latitude: 54.4, longitude: 9, admin1name: "Schleswig-Holstein" }]]);
    expect(await client.searchPlaces("Bad & Husum")).toEqual([{ name: "Husum", region: "Schleswig-Holstein", lat: 54.4, lon: 9 }]);
    expect(calls[0].url).toBe("/search/places?name=Bad%20%26%20Husum");
    const style = (mapLightStyleUrl?: string) => fake(() => [200, { mapLightStyleUrl }]).client.mapStyle();
    expect(await style("https://karte.example/stil.json")).toBe("https://karte.example/stil.json");
    expect(await style("javascript:alert(1)")).toBeNull();
    expect(await style()).toBeNull();
  });
  it("erklärt eine in Immich scheiternde Motivsuche", async () => {
    const { client } = fake(() => [500, { message: "Internal server error" }]);
    await expect(client.smartSearch("album", { query: "Berg" })).rejects.toThrow(/Machine-Learning-Modul/);
    await expect(client.smartSearch("album", { similarTo: "1" })).rejects.toThrow(/Fehler 500/);
  });
  it.each([
    [401, {}, /lehnt den API-Key ab/],
    [403, { message: "Missing required permission: album.read" }, /album\.read/],
    [500, {}, /Fehler 500/],
  ])("übersetzt Fehler %i", async (status, body, text) => {
    await expect(fake(() => [status, body]).client.albums()).rejects.toThrow(text);
  });
  it("meldet fehlende Rechte und alte Versionen schon bei der Anmeldung", async () => {
    const run = (minor: number, permissions: string[]) =>
      fake(({ url }) => [200, url === "/server/version" ? { major: 3, minor } : url === "/users/me" ? { id: "eva", name: "Eva" } : { permissions }]).client.verify();
    await expect(run(1, ["all"])).rejects.toThrow(/zu alt/);
    await expect(run(2, ["user.read", "album.read"])).rejects.toThrow(/asset\.read, asset\.view/);
    await expect(run(2, ["all"])).resolves.toEqual({ id: "eva" });
  });
  it("erklärt, warum die Anmeldung nicht beginnt", async () => {
    const run = (oauth: boolean, status = 201, url = "https://anbieter.example/auth") =>
      fake((c) => (c.url === "/server/version" ? [200, { major: 4, minor: 0 }] : c.url === "/server/features" ? [200, { oauth }] : [status, { url }])).client.startLogin("https://buch/cb", "s", "c");
    await expect(run(false)).rejects.toThrow(/OAuth nicht eingeschaltet/);
    await expect(run(true, 500)).rejects.toThrow(/erreicht der Immich-Server den Anmeldedienst nicht/);
    await expect(run(true, 201, "javascript:alert(1)")).rejects.toThrow(/ungültige Anmeldeadresse/);
    await expect(run(true)).resolves.toBe("https://anbieter.example/auth");
  });
  it("nennt einen nicht erreichbaren Server beim Namen", async () => {
    const c = new ImmichClient("k", "http://immich", (async () => { throw new TypeError("fetch failed"); }) as typeof fetch);
    await expect(c.albums()).rejects.toThrow(/nicht erreichbar/);
  });
});

it("dreht EXIF-Maße, wenn Immich keine Anzeigemaße liefert", () => {
  const p = toPhoto(asset("1", { width: null, height: null, exifInfo: { exifImageWidth: 4000, exifImageHeight: 3000, orientation: "6" } }));
  expect([p.width, p.height]).toEqual([3000, 4000]);
});
it("rechnet Gesichtsrahmen in Anteile um", () => {
  expect(toFace({ boundingBoxX1: 10, boundingBoxX2: 30, boundingBoxY1: 20, boundingBoxY2: 60, imageWidth: 100, imageHeight: 200, person: null })).toEqual({ x: 0.1, y: 0.1, w: 0.2, h: 0.2, name: null });
});
