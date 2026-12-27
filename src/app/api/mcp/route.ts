import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { errorResponse, HttpError } from "@/lib/api";
import { env } from "@/lib/env";
import { buildServer } from "@/lib/mcp/server";
import { authenticate } from "@/lib/tokens";

/**
 * Zugang für Agenten. Einzige Route ohne route(...): Hier gilt das Zugriffstoken statt der Browser-Sitzung,
 * ein Sitzungs-Cookie wird nicht beachtet.
 */
export async function POST(req: Request): Promise<Response> {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(env.appUrl).origin) throw new HttpError(403, "Anfrage von fremder Herkunft abgelehnt.");
    const agent = await authenticate(req);
    if (!agent) return Response.json({ error: "Zugriffstoken fehlt, ist ungültig, abgelaufen oder widerrufen." }, { status: 401, headers: { "www-authenticate": "Bearer" } });
    // Zustandslos: eigener Server und Transport je Anfrage, so teilen sich zwei Konten nie etwas.
    const server = buildServer(agent, req.signal);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      const res = await transport.handleRequest(req);
      res.headers.set("cache-control", "no-store");
      return res;
    } finally {
      await server.close();
    }
  } catch (e) {
    return errorResponse(e);
  }
}

const refuse = () => new Response(null, { status: 405, headers: { allow: "POST" } });
export { refuse as GET, refuse as DELETE };
