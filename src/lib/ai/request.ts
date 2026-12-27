import "server-only";
import type { User } from "@prisma/client";
import { HttpError } from "../api";
import { env } from "../env";
import { ownProject, readBook } from "../projects";
import { AiError } from "./claude";
import { prepare } from "./generate";
import { aiRequestSchema } from "./schema";

export async function readAiRequest(httpReq: Request, user: User, id: string) {
  const project = await ownProject(user, id);
  if (!env.anthropicKey) throw new HttpError(422, "Auf dem Server ist kein ANTHROPIC_API_KEY hinterlegt.", "no_ai_key");
  const req = aiRequestSchema.parse(await httpReq.json());
  if (req.revision !== project.revision) throw new HttpError(409, "Das Buch wurde in einem anderen Fenster geändert.", "conflict");
  const book = readBook(project);
  try {
    return { req, book, prepared: await prepare(user, project, book, req) };
  } catch (e) {
    throw e instanceof AiError ? new HttpError(422, e.message) : e;
  }
}
