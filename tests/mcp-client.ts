import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

type Part = { type: string; text?: string; data?: string };
/** Kleiner Agent für Tests. `log` sammelt jede Antwort im Wortlaut, damit sich Datenschutz daran prüfen lässt. */
export async function connect(base: string, token: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/api/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  const log: string[] = [];
  const raw = async (name: string, args: object = {}) => {
    const r = (await client.callTool({ name, arguments: { ...args } })) as { isError?: boolean; content: Part[] };
    log.push(JSON.stringify(r));
    return r;
  };
  return {
    client, log, raw,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async call(name: string, args: object = {}): Promise<any> {
      const r = await raw(name, args);
      if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
      return JSON.parse(r.content[0].text!);
    },
    async error(name: string, args: object = {}) {
      const r = await raw(name, args);
      if (!r.isError) throw new Error(`${name} hätte scheitern müssen`);
      return r.content[0].text!;
    },
  };
}
