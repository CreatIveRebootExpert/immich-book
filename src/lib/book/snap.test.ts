import { expect, it } from "vitest";
import { DEFAULT_PRINT } from "./presets";
import { resize, snapDelta, snapLines } from "./snap";

const corner = (r: { x: number; y: number; w: number; h: number }, deg: number, sx: number, sy: number) => {
  const a = (deg * Math.PI) / 180, dx = (sx * r.w) / 2, dy = (sy * r.h) / 2;
  return [r.x + r.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), r.y + r.h / 2 + dx * Math.sin(a) + dy * Math.cos(a)];
};
it.each([0, 30, 90, 215])("hält bei %i Grad die gegenüberliegende Ecke fest", (rotation) => {
  const el = { x: 40, y: 40, w: 60, h: 30, rotation };
  const next = resize(el, "se", 130, 120, false);
  const [a, b] = [corner(el, rotation, -1, -1), corner(next, rotation, -1, -1)];
  expect(b[0]).toBeCloseTo(a[0]);
  expect(b[1]).toBeCloseTo(a[1]);
});
it("behält das Seitenverhältnis und eine Mindestgröße", () => {
  const el = { x: 0, y: 0, w: 60, h: 30, rotation: 0 };
  const r = resize(el, "se", 90, 10, true);
  expect(r.w / r.h).toBeCloseTo(2);
  expect(resize(el, "e", -50, 0, false).w).toBe(5);
});
it("rastet am Mindestabstand des Nachbarn ein", () => {
  const lines = snapLines(DEFAULT_PRINT, "right", [{ x: 20, y: 20, w: 50, h: 50 }]);
  expect(snapDelta([73.2], lines.x, 1).delta).toBeCloseTo(0.8);
  expect(snapDelta([90], lines.x, 1).line).toBeNull();
});
