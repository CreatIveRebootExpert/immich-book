import "server-only";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { HttpError } from "./api";
import { env } from "./env";

export const dataPath = (...parts: string[]) => path.join(env.dataDir, ...parts);

export async function readUpload(req: Request, maxBytes: number) {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes + 10_000) throw new HttpError(413, "Die Datei ist zu groß.");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Es wurde keine Datei übertragen.");
  if (file.size > maxBytes) throw new HttpError(413, "Die Datei ist zu groß.");
  return { name: file.name, data: Buffer.from(await file.arrayBuffer()) };
}

/** Dateinamen vergibt immer der Server, der Name des Uploads landet nie im Pfad. */
export async function store(kind: "icc" | "fonts", ext: string, data: Buffer) {
  const file = `${nanoid()}.${ext}`;
  await mkdir(dataPath(kind), { recursive: true });
  await writeFile(dataPath(kind, file), data);
  return file;
}
export const discard = (kind: "icc" | "fonts" | "exports", file: string) => rm(dataPath(kind, path.basename(file)), { force: true });
