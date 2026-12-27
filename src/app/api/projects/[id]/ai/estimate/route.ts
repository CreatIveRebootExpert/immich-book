import { estimate } from "@/lib/ai/generate";
import { readAiRequest } from "@/lib/ai/request";
import { route } from "@/lib/api";

/** Umfang und Kosten vorab. Sendet nichts an Anthropic. */
export const POST = route<{ id: string }>(async (req, user, { id }) => Response.json(estimate((await readAiRequest(req, user, id)).prepared)));
