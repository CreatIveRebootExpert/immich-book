import { afterEach, expect, it, vi } from "vitest";
import { api } from "./fetcher";

afterEach(() => vi.unstubAllGlobals());

it("meldet einen Abbruch beim Lesen der Antwort als Fehler, nicht als leere Antwort", async () => {
  const c = new AbortController();
  vi.stubGlobal("fetch", async () => ({ ok: true, status: 200, json: async () => { c.abort(); throw new DOMException("abgebrochen", "AbortError"); } }));
  await expect(api("/x", { signal: c.signal })).rejects.toThrow("abgebrochen");
});
