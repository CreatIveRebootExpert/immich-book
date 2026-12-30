import { describe, expect, it } from "vitest";
import { contours, COVERS, coverRings, fineTiles } from "./cover";
import { serverDetail, serverWorld } from "./server";

describe("Landschaft", () => {
  it.each([["Sahara", 23, 10, "desert"], ["Amazonas", -5, -63, "forest"], ["Alpen", 46.5, 9.8, "mountain"], ["Grönland", 72, -40, "ice"], ["Antarktis", -80, 60, "ice"]] as const)("%s", async (_, lat, lon, cover) => {
    const { w, cells } = (await serverWorld()).cover!, i = Math.floor((90 - lat) * 20) * w + Math.floor((lon + 180) * 20);
    expect((cells[i >> 1] >> (i & 1 ? 4 : 0)) & 15).toBe(COVERS[cover]);
  });
  it("wählt feine Kacheln nur für nahe Reisen, auch über die Datumsgrenze", () => {
    expect(fineTiles([{ lat: 47.25, lon: 11.45 }, { lat: 46.42, lon: 11.67 }])).toContain("7-31");
    expect(fineTiles([{ lat: -17, lon: 179.5 }, { lat: -17, lon: -179.5 }])).toEqual(expect.arrayContaining(["17-59", "17-0"]));
    expect(fineTiles([{ lat: 50, lon: 8 }, { lat: 25, lon: 55 }])).toEqual([]);
    expect(fineTiles([])).toEqual([]);
  });
  it("zeichnet Tirol fein: Wald, Gipfel und Gletscher statt weniger Kästchen", async () => {
    const world = await serverWorld(), near = await serverDetail(world, [{ lat: 47.25, lon: 11.45 }, { lat: 46.42, lon: 11.67 }]);
    const draw = (w: typeof world) => coverRings(w.cover!, { x: 0, y: 0, w: 210, h: 297 }, 1, (x, y) => ({ lon: 10.8 + x / 150, lat: 47.6 - y / 220 }));
    const [far, fine] = [draw(world), draw(near)];
    expect(far.ice).toHaveLength(0);
    expect(fine.ice.length).toBeGreaterThan(3);
    expect(fine.forest.length + fine.mountain.length).toBeGreaterThan(2 * (far.forest.length + far.mountain.length));
    // Fehlt eine Kachel, gilt ganz das grobe Raster.
    const cover = near.cover!, tiles = new Map(cover.fine!.tiles);
    tiles.delete("7-31");
    expect(draw({ ...near, cover: { ...cover, fine: { ...cover.fine!, tiles } } })).toEqual(far);
  });
  it("umrandet Flächen samt Löchern mit geschlossenen Ringen", () => {
    const rows = ["0000000", "0111110", "0100010", "0101010", "0100010", "0111110", "0000000"];
    const rings = contours(Float32Array.from(rows.join("")), 7, 7, 0.5);
    expect(rings).toHaveLength(3);
    for (const r of rings) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThanOrEqual(1.01); });
  });
});
