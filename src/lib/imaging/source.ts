import "server-only";
import type { User } from "@prisma/client";
import sharp from "sharp";
import { HttpError } from "../api";
import { immichFor } from "../immich/for-user";
import { cached } from "./cache";
import { HEAD_BYTES, isHeif, readHdr, type Hdr } from "./hdr";
import { decodeHdr } from "./heic";

/** Kantenlänge des Ausgangsbilds für den Bildschirm, mehr zeigt keine Vorschau */
const SCREEN_EDGE = 2160;

async function hdrOf(user: User, id: string): Promise<Hdr | null> {
  const found = await cached(user.id, `v1|hdr|${id}`, async () => {
    // Ohne Original bleibt es bei Immichs Fassung
    const head = await immichFor(user).head(id, HEAD_BYTES).catch((e) => { if (e instanceof HttpError && e.status === 404) return Buffer.alloc(0); throw e; });
    return Buffer.from(JSON.stringify(readHdr(head)));
  });
  return JSON.parse(found.toString()) as Hdr | null;
}

/**
 * HDR-Fotos entstehen für Bildschirm und Druck aus dem Original. Immichs Vorschau taugt dafür nicht: Je nach Zeitpunkt
 * ihrer Erzeugung enthält sie die HDR-Werte unverändert (grau und flau) oder schon umgerechnet, ohne dass man es ihr ansieht.
 */
async function fromHdr(user: User, id: string, hdr: Hdr): Promise<Buffer | null> {
  const original = await immichFor(user).original(id);
  if (!isHeif(original)) return null; // in Immich bearbeitet und daher schon ein JPEG
  try {
    const { data, width, height } = await decodeHdr(original, hdr);
    return await sharp(data, { raw: { width, height, channels: 3 } }).withIccProfile("srgb").jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer();
  } catch (e) {
    console.warn("HDR-Original nicht lesbar, es bleibt bei Immichs Fassung:", (e as Error).message);
    return null;
  }
}

/** Ausgangsbild für den Druck in der besten verfügbaren Auflösung */
export const printSource = (user: User, id: string): Promise<Buffer> =>
  cached(user.id, `v4|best|${id}`, async () => {
    const hdr = await hdrOf(user, id);
    return (hdr && (await fromHdr(user, id, hdr))) ?? immichFor(user).best(id);
  });

/** Ausgangsbild für Bildschirm und Claude */
export const screenSource = (user: User, id: string): Promise<Buffer> =>
  cached(user.id, `v4|preview|${id}`, async () => {
    if (!(await hdrOf(user, id))) return immichFor(user).view(id, "preview");
    return sharp(await printSource(user, id)).autoOrient().resize({ width: SCREEN_EDGE, height: SCREEN_EDGE, fit: "inside", withoutEnlargement: true }).withIccProfile("srgb").jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
  });
