"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, type RefObject } from "react";
import * as THREE from "three";
import type { Slice } from "./textures";

const SEGMENTS = 40;
/** Wie weit die Außenkante beim Blättern zurückbleibt, in Bogenmaß */
const CURL = 0.9;
export type Face = { texture: THREE.Texture | null; slice?: Slice; color: string };

/** Dieselbe Fläche zweimal: von vorn mit dem einen Bild, von hinten mit dem anderen. */
function sheet(slice: Slice, mirrored: boolean) {
  const g = new THREE.PlaneGeometry(1, 1, SEGMENTS, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const s = (i % (SEGMENTS + 1)) / SEGMENTS;
    uv.setX(i, slice[0] + (slice[1] - slice[0]) * (mirrored ? 1 - s : s));
  }
  return g;
}

/** Biegt die Fläche um den Falz bei x = 0: t = 0 liegt rechts, t = 1 links. */
function bend(g: THREE.BufferGeometry, w: number, h: number, t: number, curl: number) {
  const pos = g.attributes.position;
  let x = 0;
  let z = 0;
  for (let i = 0; i <= SEGMENTS; i++) {
    pos.setXYZ(i, x, h / 2, z);
    pos.setXYZ(i + SEGMENTS + 1, x, -h / 2, z);
    const angle = Math.PI * t - curl * Math.sin(Math.PI * t) * ((i + 0.5) / SEGMENTS);
    x += (w / SEGMENTS) * Math.cos(angle);
    z += (w / SEGMENTS) * Math.sin(angle);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
}

/** `position` ist die Stelle im Buch; dieses Blatt wendet zwischen `index` und `index + 1`. */
export function Leaf({ w, h, position, index, rigid, front, back, z = 0 }: { w: number; h: number; position: RefObject<number>; index: number; rigid?: boolean; front: Face; back: Face; z?: number }) {
  const [f0, f1] = front.slice ?? [0, 1];
  const [b0, b1] = back.slice ?? [0, 1];
  const a = useMemo(() => sheet([f0, f1], false), [f0, f1]);
  const b = useMemo(() => sheet([b0, b1], true), [b0, b1]);
  useEffect(() => () => { a.dispose(); b.dispose(); }, [a, b]);
  const update = () => {
    const t = Math.min(1, Math.max(0, position.current - index));
    for (const g of [a, b]) bend(g, w, h, t, rigid ? 0 : CURL);
  };
  useLayoutEffect(update);
  useFrame(update);
  const material = (face: Face, side: THREE.Side) => <meshBasicMaterial key={face.texture?.uuid ?? "leer"} map={face.texture} color={face.texture ? "#ffffff" : face.color} side={side} />;
  return (
    <group position-z={z}>
      <mesh geometry={a} frustumCulled={false}>{material(front, THREE.FrontSide)}</mesh>
      <mesh geometry={b} frustumCulled={false}>{material(back, THREE.BackSide)}</mesh>
    </group>
  );
}
