import "server-only";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { Hdr } from "./hdr";
import type { HdrDone, HdrJob } from "./hdr-worker";

type Picture = { data: Uint8Array<ArrayBuffer>; width: number; height: number };
type Task = { job: HdrJob; resolve: (p: Picture) => void; reject: (e: Error) => void };
type Slot = { worker: Worker; task: Task | null; idle?: NodeJS.Timeout };

/** Jeder Thread belegt bei 24 Megapixeln mehrere hundert MB, daher höchstens zwei und nach kurzer Pause wieder keiner. */
const MAX = Math.min(2, Math.max(1, availableParallelism() >> 1));
const IDLE_MS = 20_000;
const slots: Slot[] = [];
const waiting: Task[] = [];
let count = 0;

function start(): Slot {
  const slot: Slot = { worker: new Worker(new URL("./hdr-worker.ts", import.meta.url)), task: null };
  slot.worker.on("message", (m: HdrDone) => {
    const task = slot.task;
    slot.task = null;
    if (m.data) task?.resolve({ data: m.data, width: m.width, height: m.height });
    else task?.reject(new Error(m.error));
    next();
  });
  const gone = (e: Error) => {
    clearTimeout(slot.idle);
    if (slots.includes(slot)) slots.splice(slots.indexOf(slot), 1);
    slot.task?.reject(e);
    slot.task = null;
    next();
  };
  slot.worker.on("error", gone);
  slot.worker.on("exit", () => gone(new Error("Umrechnung abgebrochen")));
  slots.push(slot);
  return slot;
}

function next() {
  while (waiting.length) {
    const slot = slots.find((s) => !s.task) ?? (slots.length < MAX ? start() : null);
    if (!slot) return;
    clearTimeout(slot.idle);
    slot.worker.ref();
    slot.task = waiting.shift()!;
    slot.worker.postMessage(slot.task.job);
  }
  for (const s of slots) if (!s.task) {
    clearTimeout(s.idle);
    s.worker.unref();
    s.idle = setTimeout(() => void s.worker.terminate(), IDLE_MS).unref();
  }
}

/** Entpackt ein HDR-Foto mit voller Farbtiefe und rechnet es nach sRGB um; die Drehung ist danach eingerechnet. */
export const decodeHdr = (file: Buffer, hdr: Hdr) =>
  new Promise<Picture>((resolve, reject) => {
    waiting.push({ job: { id: ++count, file, hdr }, resolve, reject });
    next();
  });
