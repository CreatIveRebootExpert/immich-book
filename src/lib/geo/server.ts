import { readFile } from "node:fs/promises";
import path from "node:path";
import { readCover, withFine } from "./cover";
import { readWorld, type World } from "./world";

let world: Promise<World> | undefined;
/** Weltkarte für den Server, einmal gelesen */
export function serverWorld(): Promise<World> {
  world ??= (async () => {
    const [shapes, cover] = await Promise.all(["welt.json", "landschaft.bin"].map((f) => readFile(path.join(process.cwd(), "public/geo", f))));
    return readWorld(JSON.parse(shapes.toString("utf8")), await readCover(new Uint8Array(cover)));
  })();
  world.catch(() => { world = undefined; });
  return world;
}

/** Weltkarte mit feiner Landschaft rund um die Orte der Reise */
export const serverDetail = (world: World, stops: { lat: number; lon: number }[]): Promise<World> =>
  withFine(world, stops, async (f) => new Uint8Array(await readFile(path.join(process.cwd(), "public/geo/fein", f))));
