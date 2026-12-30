import type { BookStyle, Frame } from "../book/schema";
import { luminance, mix } from "./color";

/** Rahmen für Fotos, Karten und Flächen, gezeichnet in `render/frames.ts`. Das Sofortbild ist ein eigenes Feld am Foto, weil es eine Bildunterschrift trägt. */
export const FRAMES = ["line", "scroll", "corners", "wood", "rope", "deco", "stamp"] as const;
export type FrameKind = (typeof FRAMES)[number];

type Kind = { name: string; /** Übliche Breite als Anteil der kürzeren Seite */ size: number; /** Rand oben und unten sowie links und rechts, in Rahmenbreiten */ inset: [number, number] };
export const FRAME_KINDS: Record<FrameKind, Kind> = {
  line: { name: "Feine Linien", size: 0.03, inset: [1, 1] },
  scroll: { name: "Alte Landkarte", size: 0.055, inset: [2.5, 1.7] },
  corners: { name: "Blütenecken", size: 0.055, inset: [1, 1] },
  wood: { name: "Holzrahmen", size: 0.055, inset: [1, 1] },
  rope: { name: "Tau", size: 0.055, inset: [1, 1] },
  deco: { name: "Art déco", size: 0.045, inset: [1, 1] },
  stamp: { name: "Briefmarke", size: 0.05, inset: [1, 1] },
};

/** Der Rahmen zum Buchstil folgt dem Leitmotiv, so passt er auch zu angepassten Stilen. */
const MOTIFS: Record<string, FrameKind> = { palm: "scroll", "blossom-branch": "corners", fern: "wood", waves: "rope", sun: "deco" };
export const styleFrame = (style: Pick<BookStyle, "ornament">): FrameKind => MOTIFS[style.ornament] ?? "line";

/** Farben eines Rahmens im Ton des Buchstils; Holz, Tau und Pergament behalten ihren Grundton. */
export function frameColors({ colors }: Pick<BookStyle, "colors">, kind: FrameKind): Pick<Frame, "color" | "paper"> {
  const light = luminance(colors.paper) >= 0.35;
  switch (kind) {
    case "scroll": return { color: mix("#86552a", colors.accent, 0.2), paper: light ? mix("#e9d0a0", colors.paper, 0.2) : mix("#dfc393", colors.accent, 0.12) };
    case "wood": return { color: mix("#8a5c34", colors.accent, 0.3), paper: colors.paper };
    case "rope": return { color: mix("#c8a066", colors.accent, 0.2), paper: colors.paper };
    case "stamp": return { color: colors.accent, paper: light ? "#ffffff" : colors.ink };
    default: return { color: colors.accent, paper: colors.paper };
  }
}

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Rahmen in üblicher Breite für eine Fläche dieser Größe */
export const makeFrame = (style: Pick<BookStyle, "colors">, kind: FrameKind, size: { w: number; h: number }): Frame => ({ kind, width: Math.min(50, Math.max(0.5, r2(Math.min(size.w, size.h) * FRAME_KINDS[kind].size))), ...frameColors(style, kind) });

/** Tatsächliche Breite und Ränder; auch in winzigen Rahmen bleibt ein Bild übrig. */
export function frameInsets(size: { w: number; h: number }, frame: Pick<Frame, "kind" | "width">): { width: number; x: number; y: number } {
  const [v, side] = FRAME_KINDS[frame.kind].inset;
  const width = frame.width * Math.min(1, (size.w * 0.8) / (2 * side * frame.width || 1), (size.h * 0.8) / (2 * v * frame.width || 1));
  return { width, x: side * width, y: v * width };
}
