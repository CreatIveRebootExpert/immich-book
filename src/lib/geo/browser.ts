import { readCover, withFine } from "./cover";
import { readWorld, type World } from "./world";

let world: Promise<World> | undefined;
/** Weltkarte für den Browser, erst im Modus „Reise“ geladen */
export function browserWorld(): Promise<World> {
  world ??= (async () => {
    const [shapes, cover] = await Promise.all(["welt.json", "landschaft.bin"].map(async (f) => { const r = await fetch(`/geo/${f}`); if (!r.ok) throw new Error("Weltkarte fehlt"); return r; }));
    return readWorld(await shapes.json(), await readCover(new Uint8Array(await cover.arrayBuffer())));
  })();
  world.catch(() => { world = undefined; });
  return world;
}

/** Weltkarte mit feiner Landschaft rund um die Orte der Reise */
export const browserDetail = (world: World, stops: { lat: number; lon: number }[]): Promise<World> =>
  withFine(world, stops, async (f) => { const r = await fetch(`/geo/fein/${f}`); if (!r.ok) throw new Error("Landschaft fehlt"); return new Uint8Array(await r.arrayBuffer()); });
