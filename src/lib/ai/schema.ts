import { z } from "zod";

export const aiRequestSchema = z.object({
  mode: z.enum(["book", "page", "texts"]),
  page: z.number().int().min(0).max(299).default(0),
  wish: z.string().trim().max(1000, "Der Wunsch darf höchstens 1000 Zeichen lang sein.").default(""),
  revision: z.number().int(),
});
export type AiRequest = z.infer<typeof aiRequestSchema>;

/** Antwort für „ganzes Buch“ und „Seite“. Leere Zeichenkette heißt: kein Text, Hintergrund unverändert. */
export const planSchema = z.object({
  pages: z.array(z.object({
    template: z.string().describe("id einer Vorlage aus der Liste"),
    photos: z.array(z.string()).describe("Kürzel der Fotos in Leserichtung, Anzahl passend zur Vorlage"),
    title: z.string().describe("Überschrift oder leer"),
    caption: z.string().describe("Bildtext oder leer"),
    background: z.string().describe("id eines Hintergrunds oder leer"),
  })),
});
export type Plan = z.infer<typeof planSchema>;
export const textsSchema = z.object({ texts: z.array(z.object({ id: z.string().describe("Kürzel des Textfelds"), text: z.string() })) });
export type Texts = z.infer<typeof textsSchema>;

export type AiEstimate = { photos: number; images: number; parts: number; inputTokens: number; outputTokens: number; cost: number; maxCost: number };
export type AiResult = { pages: { index: number; page: import("../book/types").Page }[]; note: string; cost: number };
export type AiEvent = { type: "progress"; text: string; done: number; total: number } | ({ type: "done" } & AiResult) | { type: "error"; message: string };
