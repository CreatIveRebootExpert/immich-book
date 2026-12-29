"use client";
import type { AiEvent, AiRequest } from "@/lib/ai/schema";

export type AiProgress = Extract<AiEvent, { type: "progress" }>;

/** Startet den Lauf, meldet den Fortschritt und liefert den Vorschlag. Das Buch bleibt dabei unverändert. */
export async function runClaude(projectId: string, body: Partial<AiRequest>, signal: AbortSignal, onProgress: (p: AiProgress) => void) {
  const res = await fetch(`/api/projects/${projectId}/ai/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `Fehler ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      const e = JSON.parse(line) as AiEvent;
      if (e.type === "progress") onProgress(e);
      else if (e.type === "error") throw new Error(e.message);
      else return e;
    }
  }
  throw new Error("Die Verbindung ist abgebrochen. Das Buch bleibt unverändert.");
}

export const dollars = (v: number) => `${v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
