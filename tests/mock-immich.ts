/** Nachbau der genutzten Immich-Endpunkte mit künstlichen Fotos. Start: npm run mock:immich */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import sharp from "sharp";

const PORT = Number(process.env.MOCK_PORT || 3199);
const V4 = process.env.MOCK_VERSION === "4";
const ML = process.env.MOCK_ML !== "0";
const uuid = (kind: number, i: number) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
const ALBUMS = [
  { id: uuid(9, 1), name: "Testalbum Küste", count: 48, videos: 2 },
  { id: uuid(9, 2), name: "Testalbum groß", count: 200, videos: 0 },
];
const PEOPLE = ["Ada", "Bruno", "Cleo"];
const personId = (i: number) => uuid(6, i);
/** HDR-Foto (PQ, BT.2020) wie aus einer Kamera, dazu die flaue Fassung, die Immich daraus macht */
const HDR = { heic: readFileSync(path.join(import.meta.dirname, "fixtures/hdr-pq.heic")), view: path.join(import.meta.dirname, "fixtures/hdr-pq-immich.png") };
/** Nutzer mit festem API-Key und fester Sitzung */
const USERS = (["admin", "second"] as const).map((who, i) => ({ who, id: uuid(5, i), key: `mock-key-${who}`, session: `mock-session-${who}`, ...(JSON.parse(readFileSync(path.join(import.meta.dirname, "check-accounts.json"), "utf8"))[who] as { name: string; admin: boolean }) }));
const RIGHTS = ["user.read", "album.read", "asset.read", "asset.view", "asset.download", "face.read", "person.read"];
const PLACES = [["Husum", "Deutschland"], ["Skagen", "Dänemark"], [null, null]];
/** Je Ort zwei Fotospots im Abstand von gut einem Kilometer; am dritten Ort fehlt der Empfang. */
const COORDS = [[54.477, 9.051], [57.72, 10.58], null];
const TOWNS = [{ name: "Husum", latitude: 54.476, longitude: 9.051, admin1name: "Schleswig-Holstein" }, { name: "Husum", latitude: 52.56, longitude: 9.25, admin1name: "Niedersachsen" }, { name: "Skagen", latitude: 57.721, longitude: 10.584, admin1name: "Nordjylland" }];
type P = ReturnType<typeof photo>;
function photo(album: number, i: number) {
  const portrait = i % 4 === 1;
  const [w, h] = i % 11 === 7 ? [900, 600] : portrait ? [3000, 4000] : i % 9 === 4 ? [4000, 4000] : [4500, 3000];
  const faces = i % 3 === 0 ? 0 : i % 3;
  return { id: uuid(album, i), i, w, h, faces, turned: portrait, heic: i % 13 === 6, sign: i % 8 === 3, hdr: i === 45, video: false };
}
const photos = new Map<string, P>();
const byAlbum = new Map(ALBUMS.map((a, n) => {
  const list = Array.from({ length: a.count + a.videos }, (_, i) => ({ ...photo(n + 1, i), video: i >= a.count }));
  list.forEach((p) => photos.set(p.id, p));
  return [a.id, list];
}));
const faceBox = (p: P, k: number) => ({ cx: p.w * (0.3 + 0.35 * k), cy: p.h * 0.42, r: Math.min(p.w, p.h) * 0.11 });

function svg(p: P) {
  const hue = (p.i * 47) % 360;
  const faces = Array.from({ length: p.faces }, (_, k) => {
    const { cx, cy, r } = faceBox(p, k);
    return `<path d="M${cx - r * 1.7} ${p.h}Q${cx} ${cy + r * 0.6} ${cx + r * 1.7} ${p.h}Z" fill="hsl(${hue + 150},35%,${30 + k * 15}%)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#e7b996"/><circle cx="${cx - r * 0.35}" cy="${cy - r * 0.1}" r="${r * 0.09}"/><circle cx="${cx + r * 0.35}" cy="${cy - r * 0.1}" r="${r * 0.09}"/><path d="M${cx - r * 0.4} ${cy + r * 0.35}Q${cx} ${cy + r * 0.7} ${cx + r * 0.4} ${cy + r * 0.35}" stroke="#733" stroke-width="${r * 0.08}" fill="none"/>`;
  }).join("");
  const sign = p.sign ? `<rect x="${p.w * 0.1}" y="${p.h * 0.7}" width="${p.w * 0.5}" height="${p.h * 0.14}" fill="#fff"/><text x="${p.w * 0.12}" y="${p.h * 0.8}" font-family="Helvetica,Arial,sans-serif" font-size="${p.h * 0.09}">Café am Hafen</text>` : "";
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${p.w}" height="${p.h}"><defs><linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,62%)"/><stop offset="1" stop-color="hsl(${hue + 30},60%,88%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/><circle cx="${p.w * 0.8}" cy="${p.h * 0.18}" r="${p.w * 0.06}" fill="#fff3c4"/><path d="M0 ${p.h * 0.62}Q${p.w * 0.3} ${p.h * 0.5} ${p.w * 0.55} ${p.h * 0.62}T${p.w} ${p.h * 0.6}V${p.h}H0Z" fill="hsl(${hue + 80},30%,42%)"/><path d="M0 ${p.h * 0.8}Q${p.w * 0.5} ${p.h * 0.7} ${p.w} ${p.h * 0.82}V${p.h}H0Z" fill="hsl(${hue + 60},35%,30%)"/>${faces}${sign}<text x="${p.w * 0.03}" y="${p.h * 0.12}" font-family="Helvetica,Arial,sans-serif" font-size="${p.h * 0.09}" fill="#fff">${p.i + 1}</text></svg>`);
}
const files = new Map<string, Promise<Buffer>>();
function image(p: P, kind: string) {
  const key = `${p.id}|${kind}`;
  const edge = kind === "thumbnail" ? 250 : kind === "preview" ? 1440 : 0;
  const make = async () => {
    if (p.hdr) return kind === "original" ? HDR.heic : sharp(HDR.view).resize({ width: edge || p.w }).jpeg({ quality: 95 }).toBuffer();
    const full = sharp(svg(p)).flatten();
    if (edge) return full.resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true }).jpeg().toBuffer();
    // Hochkante Originale liegen wie bei echten Kameras quer mit EXIF-Drehung vor.
    if (kind === "original" && p.turned) return sharp(await full.rotate(270).toBuffer()).withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer();
    return full.jpeg({ quality: 90 }).toBuffer();
  };
  if (!edge) return make();
  if (!files.has(key)) files.set(key, make());
  return files.get(key)!;
}
function asset(p: P) {
  const [city, country] = PLACES[Math.floor(p.i / 9) % 3];
  const coords = COORDS[Math.floor(p.i / 9) % 3];
  const taken = new Date(Date.UTC(2026, 5, 3 + Math.floor(p.i / 9), 8 + (p.i % 9), (p.i * 7) % 60)).toISOString();
  return {
    id: p.id, type: p.video ? "VIDEO" : "IMAGE", originalFileName: `IMG_${String(p.i + 1).padStart(4, "0")}.${p.video ? "MOV" : p.heic ? "HEIC" : "JPG"}`,
    originalMimeType: p.video ? "video/quicktime" : p.heic ? "image/heic" : "image/jpeg", width: p.w, height: p.h, localDateTime: taken, fileCreatedAt: taken, isFavorite: p.i % 10 === 2, isEdited: false,
    duplicateId: p.i % 16 === 8 || p.i % 16 === 9 ? uuid(7, Math.floor(p.i / 16)) : null,
    people: Array.from({ length: p.faces }, (_, k) => ({ name: PEOPLE[(p.i + k) % 3], isHidden: false })), tags: p.sign ? [{ name: "Hafen", value: "Reise/Hafen" }] : [],
    exifInfo: { exifImageWidth: p.turned ? p.h : p.w, exifImageHeight: p.turned ? p.w : p.h, orientation: p.turned ? "6" : "1", city, country, description: p.i % 12 === 5 ? "Abends am Wasser" : "", rating: null, make: "Beispiel", model: "Kamera X", lensModel: "35 mm", fNumber: 2.8, exposureTime: "1/250", iso: 200, focalLength: 35, latitude: coords ? coords[0] + (p.i % 9 > 5 ? 0.012 : 0) : null, longitude: coords ? coords[1] : null },
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url!, "http://x");
  const path = url.pathname.replace(/^\/api/, "");
  const json = (body: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  let raw = "";
  for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : {};
  const key = req.headers["x-api-key"];
  if (path === "/server/version") return json(V4 ? { major: 4, minor: 0, patch: 1 } : { major: 3, minor: 2, patch: 2 });
  if (path === "/server/features") return json({ smartSearch: ML, facialRecognition: ML, ocr: ML, oauth: true });
  // Leerer Kartenstil, damit Tests nichts aus dem Netz laden. Den Stil holt der Browser selbst, daher CORS.
  if (path === "/map-style.json") { res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }); return res.end(JSON.stringify({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#dce9ee" } }] })); }
  if (path === "/server/config") return json({ mapLightStyleUrl: process.env.MOCK_MAP_STYLE || `http://127.0.0.1:${PORT}/map-style.json` });
  // Anmeldung: Immich reicht zum Anbieter weiter, den hier /idp nachstellt, und prüft dessen Rückgabe samt PKCE.
  if (path === "/oauth/authorize") return json({ url: `http://127.0.0.1:${PORT}/idp?${new URLSearchParams({ redirect_uri: body.redirectUri, state: body.state, code_challenge: body.codeChallenge })}` }, 201);
  if (path === "/idp") {
    const q = url.searchParams;
    const link = (label: string, extra: Record<string, string>) => `<p><a href="${q.get("redirect_uri")}?${new URLSearchParams({ state: q.get("state")!, ...extra })}">${label}</a></p>`.replaceAll("&", "&amp;");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><link rel="icon" href="data:,"><h1>Anbieter</h1>${USERS.map((u) => link(u.name, { code: `${u.who}~${q.get("code_challenge")}` })).join("")}${link("Unbekannt", { code: "niemand~x" })}${link("Abbrechen", { error: "access_denied" })}`);
  }
  if (path === "/oauth/callback") {
    const q = new URL(body.url).searchParams;
    const [who, challenge] = (q.get("code") ?? "").split("~");
    const user = USERS.find((u) => u.who === who);
    if (!user || q.get("state") !== body.state || createHash("sha256").update(body.codeVerifier).digest("base64url") !== challenge) return json({ message: "OAuth authentication failed" }, 400);
    return json({ accessToken: user.session, userId: user.id, userEmail: `${user.who}@example.org`, name: user.name, isAdmin: user.admin }, 201);
  }
  const session = USERS.find((u) => req.headers.authorization === `Bearer ${u.session}`);
  if (session && path === "/auth/logout") return json({ successful: true, redirectUri: "/auth/login" });
  if (session && path === "/api-keys" && req.method === "POST")
    return JSON.stringify(body.permissions) === JSON.stringify(RIGHTS) ? json({ secret: session.key, apiKey: { name: body.name } }, 201) : json({ message: "Unerwartete Rechte" }, 400);
  const user = USERS.find((u) => u.key === key);
  if (!user) return json({ message: "Invalid API key" }, 401);
  if (path === "/api-keys/me") return json({ permissions: RIGHTS });
  if (path === "/users/me") return json({ id: user.id, name: user.name });
  if (path === "/people") return json({ people: PEOPLE.map((name) => ({ name, isHidden: false })), hidden: 0, total: PEOPLE.length, hasNextPage: false });
  if (path === "/search/places") return json(TOWNS.filter((t) => t.name.toLowerCase().includes(url.searchParams.get("name")!.toLowerCase())));
  if (path === "/albums") return json(ALBUMS.map((a) => ({ id: a.id, albumName: a.name, description: "", assetCount: a.count + a.videos, albumThumbnailAssetId: byAlbum.get(a.id)![0].id, startDate: "2026-06-03T08:00:00Z", endDate: "2026-06-08T08:00:00Z", shared: false })));
  if (path === "/search/metadata" || path === "/search/smart") {
    let list = byAlbum.get(body.filter?.albumIds?.any?.[0]) ?? [];
    if (path === "/search/smart") {
      if (!ML) return json({ message: "Smart search is not enabled" }, 400);
      list = list.filter((p) => !p.video && (body.queryAssetId ? p.i % 4 === photos.get(body.queryAssetId)!.i % 4 : /hafen|café/i.test(body.query) ? p.sign : p.faces > 0));
    }
    const size = Math.min(body.size ?? 250, 20); // kleine Seiten, damit das Blättern immer geprüft wird
    const start = Number(body.cursor ?? 0);
    const more = start + size < list.length;
    return json({ assets: { items: list.slice(start, start + size).map(asset), nextPage: null, nextCursor: more ? String(start + size) : null } });
  }
  if (path === "/faces") {
    const p = photos.get(url.searchParams.get("id")!);
    if (!p) return json({ message: "Not found" }, 404);
    return json(ML ? Array.from({ length: p.faces }, (_, k) => {
      const { cx, cy, r } = faceBox(p, k);
      return { boundingBoxX1: cx - r, boundingBoxX2: cx + r, boundingBoxY1: cy - r, boundingBoxY2: cy + r, imageWidth: p.w, imageHeight: p.h, person: { id: personId((p.i + k) % 3), name: PEOPLE[(p.i + k) % 3] } };
    }) : []);
  }
  if (/^\/people\/[\w-]+\/thumbnail$/.test(path)) {
    const data = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#e7b996" } }).jpeg().toBuffer();
    res.writeHead(200, { "content-type": "image/jpeg" });
    return res.end(data);
  }
  const m = /^\/assets\/([\w-]+)(?:\/(ocr|thumbnail|original))?$/.exec(path);
  const p = m && photos.get(m[1]);
  if (!m || !p) return json({ message: "Not found" }, 404);
  if (!m[2]) return json(asset(p));
  if (m[2] === "ocr") return json(p.sign ? [{ text: "Café am Hafen", textScore: 0.97, x1: 0.1, y1: 0.7, x2: 0.6, y2: 0.7, x3: 0.6, y3: 0.84, x4: 0.1, y4: 0.84 }] : []);
  const data = await image(p, m[2] === "original" ? "original" : url.searchParams.get("size") ?? "thumbnail");
  res.writeHead(200, { "content-type": p.hdr && m[2] === "original" ? "image/heic" : "image/jpeg" });
  res.end(data);
}).listen(PORT, "127.0.0.1", () => console.log(`Immich-Nachbau auf http://127.0.0.1:${PORT}`));
