"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import type { Slice } from "./textures";

const SEGMENTS = 48;
export type Face = { texture: THREE.Texture | null; slice?: Slice; color: string };
/**
 * Lage des offenen Buchs im Querschnitt (x nach rechts, z zum Betrachter). Beide Hälften hängen am selben
 * Gelenk bei x = 0 in der Höhe `hinge`: der obersten Lage am Rücken. `right` und `left` sind die Dicken der
 * Seitenstapel darunter, `tiltRight` und `tiltLeft` die Winkel, um die die Hälften angehoben sind.
 * `open` geht von 0 (zugeklappt) bis 1. Ein Blatt liegt bei `t` = 0 rechts und bei 1 links.
 */
export type Pose = { t: number; right: number; left: number; tiltRight: number; tiltLeft: number; hinge: number; open: number; curl: number };

/** Dicke der untersten Lage */
export const GUTTER = 0.015;
/** Anteil der Seitenbreite, auf dem sich die Seite in den Falz senkt; dahinter liegt sie glatt. */
const ROUND = 0.13;
const DIP = 0.035;

/** Richtung einer Hälfte vom Gelenk zur Außenkante, als Winkel im Querschnitt */
export const direction = (side: -1 | 1, { tiltRight, tiltLeft }: Pose) => (side > 0 ? tiltRight : Math.PI - tiltLeft);
/** Wie tief die Seite bei u (0 Falz, 1 Außenkante) unter ihrer Ebene liegt */
export const dip = (u: number, open: number) => DIP * open * Math.max(0, 1 - u / ROUND) ** 2;

function sheet(slice: Slice, mirrored: boolean) {
  const g = new THREE.PlaneGeometry(1, 1, SEGMENTS, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const s = (i % (SEGMENTS + 1)) / SEGMENTS;
    uv.setX(i, slice[0] + (slice[1] - slice[0]) * (mirrored ? 1 - s : s));
  }
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
  return g;
}

/** Querschnitt eines Blatts: gerade vom Gelenk nach außen, beim Blättern dazwischen gebogen. */
function path(w: number, pose: Pose) {
  const { t, hinge, open, curl } = pose;
  const turn = Math.sin(Math.PI * t);
  const angle = (1 - t) * direction(1, pose) + t * direction(-1, pose);
  const step = w / SEGMENTS;
  let x = 0;
  let z = hinge;
  return Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const u = i / SEGMENTS;
    const point = [x, z - dip(u, open)] as const;
    const a = angle - curl * turn * ((i + 0.5) / SEGMENTS);
    x += step * Math.cos(a);
    z += step * Math.sin(a);
    return point;
  });
}

/** Legt die Fläche aus und schattiert sie am Falz und auf der angehobenen Seite. */
function bend(g: THREE.BufferGeometry, w: number, h: number, offset: number, pose: Pose) {
  const pos = g.attributes.position;
  const color = g.attributes.color;
  const { t, tiltRight, tiltLeft, open } = pose;
  const tilt = (1 - t) * tiltRight + t * tiltLeft;
  const turn = Math.sin(Math.PI * t);
  path(w, pose).forEach(([x, z], i) => {
    const u = i / SEGMENTS;
    const shade = (1 - 0.32 * open * Math.exp(-u * 12) - 0.12 * turn * u) * (1 - 0.14 * Math.sin(tilt));
    for (const k of [i, i + SEGMENTS + 1]) {
      pos.setXYZ(k, x, k === i ? h / 2 : -h / 2, z + offset);
      color.setXYZ(k, shade, shade, shade);
    }
  });
  pos.needsUpdate = color.needsUpdate = true;
  g.computeBoundingSphere();
}

/** Ein Blatt oder eine aufliegende Seite; `pose` wird bei jedem Bild neu gefragt. */
export function Sheet({ w, h, offset = 0, pose, front, back }: { w: number; h: number; offset?: number; pose: () => Pose; front?: Face; back?: Face }) {
  const [f0, f1] = front?.slice ?? [0, 1];
  const [b0, b1] = back?.slice ?? [0, 1];
  const a = useMemo(() => sheet([f0, f1], false), [f0, f1]);
  const b = useMemo(() => sheet([b0, b1], true), [b0, b1]);
  useEffect(() => () => { a.dispose(); b.dispose(); }, [a, b]);
  const update = () => {
    const p = pose();
    bend(a, w, h, offset, p);
    bend(b, w, h, offset, p);
  };
  useLayoutEffect(update);
  useFrame(update);
  const material = (face: Face, side: THREE.Side) => <meshBasicMaterial key={face.texture?.uuid ?? "leer"} vertexColors map={face.texture} color={face.texture ? "#ffffff" : face.color} side={side} />;
  return (
    <>
      {front && <mesh geometry={a} frustumCulled={false}>{material(front, THREE.FrontSide)}</mesh>}
      {back && <mesh geometry={b} frustumCulled={false}>{material(back, THREE.BackSide)}</mesh>}
    </>
  );
}

function shapeBlock(geometry: THREE.BufferGeometry, side: -1 | 1, w: number, h: number, pose: Pose) {
  const pos = geometry.attributes.position;
  const n = SEGMENTS + 1;
  const angle = direction(side, pose);
  const thickness = side > 0 ? pose.right : pose.left;
  const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
  // nach hinten, weg von der Seite
  const [bx, bz] = [side * dz, -side * dx];
  const top = path(w, { ...pose, t: side > 0 ? 0 : 1, curl: 0 });
  const under = (u: number) => [u * w * dx + thickness * bx, pose.hinge + u * w * dz + thickness * bz] as const;
  for (let strip = 0; strip < 2; strip++) {
    const y = strip ? -h / 2 : h / 2;
    for (let i = 0; i < n; i++) {
      const [x, z] = under(i / SEGMENTS);
      pos.setXYZ(strip * n * 2 + i * 2, x, y, z);
      pos.setXYZ(strip * n * 2 + i * 2 + 1, top[i][0], y, top[i][1] - 0.002);
    }
  }
  for (const [k, y] of [h / 2, -h / 2].entries()) {
    const [x, z] = under(1);
    pos.setXYZ(n * 4 + k * 2, x, y, z);
    pos.setXYZ(n * 4 + k * 2 + 1, top[SEGMENTS][0], y, top[SEGMENTS][1] - 0.002);
  }
  pos.needsUpdate = true;
}

/** Schnittkanten eines Seitenstapels: oben, unten und außen der Vorderschnitt */
export function Block({ side, w, h, pose }: { side: -1 | 1; w: number; h: number; pose: () => Pose }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = SEGMENTS + 1;
    const uv: number[] = [];
    const index: number[] = [];
    for (let strip = 0; strip < 2; strip++) {
      for (let i = 0; i < n; i++) uv.push(i / SEGMENTS, 0, i / SEGMENTS, 1);
      for (let i = 0; i < SEGMENTS; i++) {
        const o = strip * n * 2 + i * 2;
        index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
      }
    }
    const o = n * 4;
    uv.push(0, 0, 0, 1, 1, 0, 1, 1);
    index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((o + 4) * 3), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  // Papierlagen als feine Linien
  const edges = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 64;
    const c = canvas.getContext("2d")!;
    for (let y = 0; y < 64; y++) { c.fillStyle = y % 8 < 2 ? "#b9b2a1" : y % 8 < 5 ? "#f3eee2" : "#e3ddce"; c.fillRect(0, y, 4, 1); }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => edges.dispose(), [edges]);
  const update = () => shapeBlock(geometry, side, w, h, pose());
  useLayoutEffect(update);
  useFrame(update);
  return (
    <mesh geometry={geometry} frustumCulled={false}>
      <meshBasicMaterial map={edges} side={THREE.DoubleSide} />
    </mesh>
  );
}
