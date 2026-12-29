"use client";
import { useEffect } from "react";
import { useFontVersion } from "@/components/render/PageLayer";
import { browserMetrics } from "@/lib/fonts/browser";
import type { ShelfBook } from "@/lib/library";
import { useCanvasTexture } from "./textures";

/** Buchrücken mit Titel von oben nach unten, in der Titelschrift des Buchstils. */
export function useSpineTexture(book: ShelfBook, width: number, height: number) {
  const fonts = useFontVersion();
  const { family, bold, italic } = book.font;
  useEffect(() => { browserMetrics(family, bold, italic); }, [family, bold, italic]);
  const h = 512;
  const w = Math.max(32, Math.min(160, Math.round((h * width) / height)));
  return useCanvasTexture(w, h, (c) => {
    c.fillStyle = book.colors.cover;
    c.fillRect(0, 0, w, h);
    // Kante und zwei Zierstreifen, damit die Rücken im Regal auseinanderzuhalten sind
    c.fillStyle = "rgba(0,0,0,0.18)";
    c.fillRect(0, 0, 2, h);
    c.fillRect(w - 2, 0, 2, h);
    c.fillStyle = book.colors.ink;
    c.globalAlpha = 0.6;
    c.fillRect(0, 22, w, 4);
    c.fillRect(0, h - 26, w, 4);
    c.globalAlpha = 1;
    let size = Math.min(w * 0.62, 44);
    const set = () => { c.font = `${italic ? "italic " : ""}${bold ? 700 : 400} ${size}px "${family}", Georgia, serif`; };
    set();
    const room = h - 80;
    const wide = c.measureText(book.title).width;
    if (wide > room) { size = Math.max(14, (size * room) / wide); set(); }
    let text = book.title;
    while (text.length > 1 && c.measureText(text).width > room) text = `${text.slice(0, -2)}…`;
    c.translate(w / 2, h / 2);
    c.rotate(Math.PI / 2);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, 0, 0);
  }, `${book.title}|${book.colors.cover}|${book.colors.ink}|${family}|${fonts}`);
}

export const sheetUrl = (book: ShelfBook, sheet: number | "cover") => `/api/projects/${book.id}/preview/${sheet}?v=${book.revision}`;
/** Anteile von Rückseite, Rücken und Titelseite am Bild `cover` */
export function coverSlices(book: ShelfBook) {
  const c = book.print.cover;
  if (!c) return { back: null, spine: null, front: [0, 1] as [number, number] };
  const total = 2 * c.width + c.spine;
  return { back: [0, c.width / total] as [number, number], spine: c.spine > 0 ? [c.width / total, (c.width + c.spine) / total] as [number, number] : null, front: [(c.width + c.spine) / total, 1] as [number, number] };
}
