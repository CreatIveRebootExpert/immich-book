import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

export const MODEL = "claude-opus-5-6";
export const MAX_TOKENS = 20_000;
/** US-Dollar je Token, Stand Dezember 2026 */
export const PRICE = { input: 4 / 1e6, output: 20 / 1e6 };

/** Fehler mit einer Meldung, die man Nutzern zeigen kann */
export class AiError extends Error {}

export type Image = { alias: string; jpeg: Buffer };
export type Ask<T> = { apiKey: string; system: string; prompt: string; images: Image[]; schema: z.ZodType<T>; signal: AbortSignal; onText?: (soFar: string) => void; effort?: "low" | "medium"; maxTokens?: number };

/** Fragt nur die Modellbeschreibung ab, das kostet nichts. */
export async function verifyKey(apiKey: string): Promise<void> {
  try {
    await new Anthropic({ apiKey, maxRetries: 1, timeout: 20_000 }).models.retrieve(MODEL);
  } catch (e) {
    if (e instanceof Anthropic.NotFoundError) throw new AiError(`Dieser Schlüssel hat keinen Zugriff auf das Modell ${MODEL}.`);
    throw explain(e);
  }
}

export async function ask<T>(o: Ask<T>): Promise<{ value: T; cost: number }> {
  const client = new Anthropic({ apiKey: o.apiKey, maxRetries: 2, timeout: 10 * 60_000 });
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...o.images.flatMap((i): Anthropic.Beta.BetaContentBlockParam[] => [
      { type: "text", text: `Foto ${i.alias}:` },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: i.jpeg.toString("base64") } },
    ]),
    { type: "text", text: o.prompt },
  ];
  let message: Anthropic.Beta.BetaMessage;
  try {
    const stream = client.beta.messages.stream({
      model: MODEL, max_tokens: o.maxTokens ?? MAX_TOKENS, thinking: { type: "adaptive" }, system: o.system, messages: [{ role: "user", content }],
      // Nur das Schema übergeben und selbst prüfen: Der Parser des SDK würfe bei abgeschnittener Antwort, bevor stop_reason sichtbar ist.
      output_config: { effort: o.effort ?? "medium", format: { type: "json_schema", schema: zodOutputFormat(o.schema).schema } },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    }, { signal: o.signal });
    if (o.onText) stream.on("text", (_d, all) => o.onText!(all));
    message = await stream.finalMessage();
  } catch (e) {
    throw explain(e);
  }
  if (message.stop_reason === "refusal") throw new AiError("Claude hat diese Anfrage abgelehnt. Das Buch bleibt unverändert.");
  if (message.stop_reason === "max_tokens" || message.stop_reason === "model_context_window_exceeded") throw new AiError("Die Antwort wurde zu lang und deshalb abgebrochen. Versuche es mit weniger Seiten.");
  if (message.stop_reason !== "end_turn") throw new AiError("Claude hat keine verwertbare Antwort geliefert. Bitte noch einmal versuchen.");
  const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new AiError("Claude hat keine verwertbare Antwort geliefert. Bitte noch einmal versuchen."); }
  const parsed = o.schema.safeParse(raw);
  if (!parsed.success) throw new AiError("Claude hat keine verwertbare Antwort geliefert. Bitte noch einmal versuchen.");
  const u = message.usage;
  return { value: parsed.data, cost: (u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)) * PRICE.input + u.output_tokens * PRICE.output };
}

function explain(e: unknown): unknown {
  if (e instanceof Anthropic.APIUserAbortError) return e;
  if (e instanceof Anthropic.RateLimitError) return new AiError("Das Anfragelimit bei Anthropic ist erreicht. Bitte in ein paar Minuten noch einmal versuchen.");
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new AiError("Anthropic lehnt den Schlüssel ab. Bitte in den Einstellungen prüfen.");
  if (e instanceof Anthropic.PaymentRequiredError) return new AiError("Das Guthaben bei Anthropic reicht nicht aus.");
  if (e instanceof Anthropic.ContentTooLargeError) return new AiError("Die Anfrage ist zu groß. Versuche es ohne Bilder.");
  if (e instanceof Anthropic.APIConnectionError) return new AiError("Anthropic ist nicht erreichbar.");
  if (e instanceof Anthropic.APIError) { console.error("Claude-Fehler", e.status, e.requestID); return new AiError(`Anthropic meldet einen Fehler${e.status ? ` (${e.status})` : ""}. Bitte später noch einmal versuchen.`); }
  return e;
}
