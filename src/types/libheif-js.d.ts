/** Nur die genutzten Teile; das Paket bringt für diesen Einstieg keine Typen mit. */
declare module "libheif-js/libheif-wasm/libheif-bundle.mjs" {
  type Failure = { code?: unknown } | undefined;
  type Channel = { id: unknown; width: number; height: number; stride: number; bits_per_pixel: number; data: Uint8Array<ArrayBuffer> };
  const libheif: {
    heif_context_alloc(): unknown;
    heif_context_free(ctx: unknown): void;
    heif_context_read_from_memory(ctx: unknown, data: Uint8Array): { code: unknown };
    heif_js_context_get_primary_image_handle(ctx: unknown): Failure;
    heif_js_decode_image2(handle: unknown, colorspace: unknown, chroma: unknown): { code?: unknown; image: unknown; channels: Channel[] };
    heif_image_release(image: unknown): void;
    heif_image_handle_release(handle: unknown): void;
    heif_error_code: { heif_error_Ok: unknown };
    heif_colorspace: { heif_colorspace_RGB: unknown };
    heif_chroma: { heif_chroma_interleaved_RRGGBB_LE: unknown };
    heif_channel: { heif_channel_interleaved: unknown };
  };
  export default function load(): typeof libheif;
}
