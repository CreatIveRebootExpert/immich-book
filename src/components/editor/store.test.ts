import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PRINT, newBook } from "@/lib/book/presets";
import { begin, cancelGesture, change, commit, edit, init, makeId, redo, saveNow, undo, useEditor } from "./store";
import { newText } from "./actions";

const doc = () => useEditor.getState().doc;
beforeEach(() => {
  const book = newBook(DEFAULT_PRINT, 4, makeId);
  book.pages[0].elements = [newText({ x: 20, y: 20, w: 60, h: 20 })];
  init({ project: { id: "p", title: "t", albumId: null, aiAllowImages: false, aiAllowNames: false, blockedPeople: [], series: { off: false, picks: {} } }, revision: 1, book, fonts: [], icc: [], aiReady: false });
});
const el = () => doc().pages[0].elements[0];

describe("Undo und Redo", () => {
  it("führt über 50 Schritte exakt zum Ausgangs- und Endzustand", () => {
    const start = JSON.stringify(doc());
    for (let i = 0; i < 50; i++) edit([el().id], (e) => { e.x += 0.1 * (i + 1); e.rotation = (i * 7) % 360; });
    const end = JSON.stringify(doc());
    for (let i = 0; i < 50; i++) undo();
    expect(JSON.stringify(doc())).toBe(start);
    undo();
    expect(JSON.stringify(doc())).toBe(start);
    for (let i = 0; i < 50; i++) redo();
    expect(JSON.stringify(doc())).toBe(end);
  });
  it("fasst Ziehen und Reglerbewegungen zu einem Schritt zusammen", () => {
    begin();
    for (let i = 0; i < 20; i++) edit([el().id], (e) => { e.x++; });
    commit();
    for (let i = 0; i < 5; i++) edit([el().id], (e) => { e.opacity = i / 10; }, "opacity");
    expect(useEditor.getState().past).toHaveLength(2);
    undo(); undo();
    expect(el()).toMatchObject({ x: 20, opacity: 1 });
  });
  it("verwirft abgebrochenes Ziehen spurlos", () => {
    const before = doc();
    begin();
    edit([el().id], (e) => { e.x = 99; });
    cancelGesture();
    expect(doc()).toBe(before);
    expect(useEditor.getState().past).toHaveLength(0);
  });
});

describe("Speichern", () => {
  it("speichert Änderungen nach, die während des Speicherns entstehen, und meldet Konflikte", async () => {
    const bodies: { revision: number }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => {
      bodies.push(JSON.parse(String(i.body)));
      return bodies.length < 3 ? Response.json({ revision: bodies.length + 1 }) : Response.json({ error: "x", code: "conflict" }, { status: 409 });
    }));
    change((d) => { d.pages[1].locked = true; });
    const running = saveNow();
    change((d) => { d.pages[2].locked = true; });
    await running;
    expect(useEditor.getState().save).toBe("dirty");
    await saveNow();
    expect(useEditor.getState()).toMatchObject({ save: "saved", revision: 3 });
    expect(bodies.map((b) => b.revision)).toEqual([1, 2]);
    change((d) => { d.pages[2].locked = false; });
    await saveNow();
    expect(useEditor.getState().save).toBe("conflict");
    change((d) => { d.pages[2].locked = true; });
    await saveNow();
    expect(bodies).toHaveLength(3);
    vi.unstubAllGlobals();
  });
});
