import "server-only";
import type { User } from "@prisma/client";
import { ZodError } from "zod";
import { env } from "./env";
import { currentUser } from "./session";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = () => new HttpError(404, "Nicht gefunden.");

type Ctx<P> = { params: Promise<P> };

/** Gemeinsame Hülle aller API-Routen: Anmeldung, Herkunftsprüfung, Fehlerformat. */
export function route<P = Record<string, never>>(fn: (req: Request, user: User, params: P) => Promise<Response>) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        const origin = req.headers.get("origin");
        if (origin && origin !== new URL(env.appUrl).origin)
          throw new HttpError(403, "Anfrage von fremder Herkunft abgelehnt. Stimmt APP_URL?");
      }
      const user = await currentUser();
      if (!user) throw new HttpError(401, "Bitte neu anmelden.");
      return await fn(req, user, await ctx.params);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError)
    return Response.json({ error: e.message, code: e.code, details: e.details }, { status: e.status });
  if (e instanceof ZodError)
    return Response.json({ error: e.issues[0]?.message ?? "Ungültige Eingabe.", details: e.issues }, { status: 400 });
  console.error(e);
  return Response.json({ error: "Interner Fehler." }, { status: 500 });
}
