import Anthropic from "@anthropic-ai/sdk";
import { AiError } from "@/lib/ai/claude";
import { generate } from "@/lib/ai/generate";
import { readAiRequest } from "@/lib/ai/request";
import type { AiEvent } from "@/lib/ai/schema";
import { HttpError, route } from "@/lib/api";

const running = new Set<string>();

/** Liefert Fortschritt und Vorschlag als Zeilen aus JSON. Das Buch selbst wird hier nie geändert. */
export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const input = await readAiRequest(req, user, id);
  if (running.has(user.id)) throw new HttpError(409, "Es läuft bereits eine Anordnung mit Claude.");
  running.add(user.id);
  const stop = new AbortController();
  req.signal.addEventListener("abort", () => stop.abort());
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      const send = (e: AiEvent) => { if (!stop.signal.aborted) out.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); };
      try {
        const r = await generate(user, input.book, input.req, input.prepared, stop.signal, (text, done, total) => send({ type: "progress", text, done, total }));
        send({ type: "done", ...r });
      } catch (e) {
        if (!stop.signal.aborted && !(e instanceof Anthropic.APIUserAbortError)) {
          if (!(e instanceof AiError) && !(e instanceof HttpError)) console.error(e);
          send({ type: "error", message: e instanceof AiError || e instanceof HttpError ? e.message : "Interner Fehler." });
        }
      } finally {
        running.delete(user.id);
        try { out.close(); } catch { /* Verbindung ist schon beendet */ }
      }
    },
    cancel() { stop.abort(); },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
});
