/**
 * Eigener Thread: Entpacken und Umrechnen eines 24-Megapixel-Fotos dauert ein bis zwei Sekunden und würde sonst den Server anhalten.
 * Läuft in Tests direkt in Node, deshalb Importe mit Dateiendung.
 */
import { parentPort } from "node:worker_threads";
import load from "libheif-js/libheif-wasm/libheif-bundle.mjs";
import { hdrToSrgb, type Hdr } from "./hdr.ts";

export type HdrJob = { id: number; file: Uint8Array; hdr: Hdr };
export type HdrDone = { id: number; data?: Uint8Array<ArrayBuffer>; width: number; height: number; error?: string };

const libheif = load();

function convert(file: Uint8Array, hdr: Hdr) {
  const ctx = libheif.heif_context_alloc();
  let handle: unknown, image: unknown;
  try {
    if (libheif.heif_context_read_from_memory(ctx, file).code !== libheif.heif_error_code.heif_error_Ok) throw new Error("Datei nicht lesbar");
    const h = libheif.heif_js_context_get_primary_image_handle(ctx);
    if (!h || h.code) throw new Error("kein Hauptbild");
    handle = h;
    const res = libheif.heif_js_decode_image2(h, libheif.heif_colorspace.heif_colorspace_RGB, libheif.heif_chroma.heif_chroma_interleaved_RRGGBB_LE);
    if (!res || res.code) throw new Error("Bild lässt sich nicht entpacken");
    image = res.image;
    const c = res.channels.find((x) => x.id === libheif.heif_channel.heif_channel_interleaved);
    if (!c) throw new Error("keine Bildpunkte");
    const bytes = c.data.byteOffset % 2 ? c.data.slice() : c.data;
    const pixels = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
    return { data: hdrToSrgb(pixels, c.width, c.height, c.stride / 2, c.bits_per_pixel, hdr), width: c.width, height: c.height };
  } finally {
    if (image) libheif.heif_image_release(image);
    if (handle) libheif.heif_image_handle_release(handle);
    libheif.heif_context_free(ctx);
  }
}

parentPort?.on("message", ({ id, file, hdr }: HdrJob) => {
  let done: HdrDone;
  try {
    done = { id, ...convert(file, hdr) };
  } catch (e) {
    done = { id, width: 0, height: 0, error: (e as Error).message };
  }
  parentPort!.postMessage(done, done.data ? [done.data.buffer] : []);
});
