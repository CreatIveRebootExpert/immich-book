import "server-only";
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { sha256 } from "../crypto";
import { env } from "../env";

const LIMIT = 4 * 1024 ** 3;
const running = new Map<string, Promise<Buffer>>();
let writes = 0;

const file = (userId: string, key: string) => {
  const name = sha256(key);
  return path.join(env.dataDir, "cache", userId, name.slice(0, 2), name);
};

/** Nur was schon im Cache liegt, ohne etwas zu erzeugen */
export const peek = (userId: string, key: string): Promise<Buffer | null> => readFile(file(userId, key)).catch(() => null);

/** Plattencache je Nutzer: fremde Bilder sind so nie über den Cache erreichbar. */
export async function cached(userId: string, key: string, make: () => Promise<Buffer>): Promise<Buffer> {
  const target = file(userId, key);
  try {
    const hit = await readFile(target);
    const now = new Date();
    void utimes(target, now, now).catch(() => {});
    return hit;
  } catch {}
  const pending = running.get(target);
  if (pending) return pending;
  const job = (async () => {
    const data = await make();
    await mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${nanoid(6)}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, target);
    if (++writes % 200 === 0) void prune().catch(console.error);
    return data;
  })().finally(() => running.delete(target));
  running.set(target, job);
  return job;
}

/** Entfernt die am längsten ungenutzten Dateien, sobald der Cache die Grenze überschreitet. */
async function prune() {
  const root = path.join(env.dataDir, "cache");
  const files = await Promise.all(
    (await readdir(root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map(async (f) => {
      const p = path.join(f.parentPath, f.name);
      const s = await stat(p).catch(() => null);
      return { p, size: s?.size ?? 0, used: s?.mtimeMs ?? 0 };
    }),
  );
  let total = files.reduce((sum, f) => sum + f.size, 0);
  for (const f of files.sort((a, b) => a.used - b.used)) {
    if (total <= LIMIT * 0.8) break;
    await rm(f.p, { force: true });
    total -= f.size;
  }
}
