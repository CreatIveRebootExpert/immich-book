import type { z } from "zod";
import type { faceSchema } from "./schema";
export type * from "./schema";
export type Face = z.infer<typeof faceSchema>;
