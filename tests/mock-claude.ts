/** Nachgestellte Claude-API für Tests: antwortet per SSE, merkt sich Anfragen und spielt Fehlerfälle nach. */
import { createServer } from "node:http";

type Body = { messages: { content: { type: string; text?: string }[] }[]; system: string };
let mode = "ok";
let requests: Body[] = [];
let aborted = 0;
const PORT = Number(process.env.MOCK_CLAUDE_PORT || 3197);

type Data = { kapitel?: { id: string; titel_vorgegeben?: string }[]; fotos?: { id: string }[]; vorlagen?: { id: string; fotos: number; texte?: string[] }[]; seiten?: { textfelder: { id: string }[] }[] };
function answer(body: Body): unknown {
  const prompt = body.messages[0].content.at(-1)!.text!;
  const data = JSON.parse(/<daten>\n([^\n]*)\n<\/daten>/.exec(prompt)![1]) as Data;
  if (data.kapitel) return { chapters: [...data.kapitel.map((k, i) => ({ id: k.id, title: k.titel_vorgegeben ?? `Kapitel ${i + 1}`, body: "Ein langer Tag am Wasser." })), { id: "k99", title: "gibt es nicht", body: "nirgends" }] };
  if (data.seiten) return { texts: [...data.seiten.flatMap((s) => s.textfelder.map((f) => ({ id: f.id, text: mode === "bad" ? "Viel zu lang. ".repeat(300) : "Ein Tag am Meer" }))), { id: "t999", text: "gibt es nicht" }] };
  const photos = data.fotos!.map((f) => f.id);
  const count = Number(/genau (\d+) Seiten/.exec(prompt)?.[1] ?? 1);
  const per = Math.max(1, Math.min(4, Math.ceil(photos.length / count)));
  const pages = Array.from({ length: count }, (_, i) => {
    const list = photos.slice(i * per, (i + 1) * per);
    const t = data.vorlagen!.find((v) => v.fotos === list.length && (i === 0) === !!v.texte?.includes("title")) ?? data.vorlagen!.find((v) => v.fotos === list.length)!;
    // "bad": erfundene und doppelte Fotos, unpassende Vorlage, unbekannter Hintergrund, zu wenige Seiten
    return mode === "bad" ? { template: "gibt-es-nicht", photos: [...list, "f1", "f1", "f9999"], title: "", caption: "", background: "xyz" } : { template: t.id, photos: list, title: i === 0 && t.texte ? "Unser Sommer" : "", caption: "", background: i % 2 ? "weiss" : "" };
  });
  return { pages: mode === "bad" ? pages.slice(0, Math.max(1, count - 2)) : pages };
}

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const json = (o: unknown, status = 200, headers = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(o)); };
    if (req.url === "/__mode") { mode = JSON.parse(raw).mode; requests = []; aborted = 0; return json({}); }
    if (req.url === "/__requests") return json({ requests, aborted });
    if (req.headers.authorization !== "Bearer mock-claude-key") return json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, 401);
    if (!req.url?.startsWith("/v1/messages") || req.method !== "POST") return json({ ok: true });
    const body = JSON.parse(raw) as Body;
    requests.push(body);
    if (mode === "rate") return json({ type: "error", error: { type: "rate_limit_error", message: "limit" } }, 429, { "retry-after": "0" });
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.on("close", () => { if (!res.writableEnded) aborted++; });
    const send = (o: { type: string }) => res.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
    send({ type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 1 } } } as never);
    const text = mode === "refusal" ? "" : mode === "invalid" ? '{"pages":[{"template":5}]}' : JSON.stringify(answer(body));
    send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } as never);
    const cut = mode === "max" || mode === "schema" ? text.slice(0, text.length / 2) : text;
    for (let i = 0; i < cut.length; i += 200) {
      if (res.destroyed) return;
      send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: cut.slice(i, i + 200) } } as never);
      if (mode === "slow") await new Promise((r) => setTimeout(r, 400));
    }
    send({ type: "content_block_stop", index: 0 } as never);
    send({ type: "message_delta", delta: { stop_reason: { refusal: "refusal", max: "max_tokens", schema: "schema_enforcement_failed" }[mode] ?? "end_turn", stop_sequence: null }, usage: { output_tokens: 1000 } } as never);
    send({ type: "message_stop" });
    res.end();
  });
}).listen(PORT, "127.0.0.1", () => console.log(`Claude-Nachbau auf ${PORT}`));
