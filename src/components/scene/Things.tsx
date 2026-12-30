"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { useCanvasTexture } from "./textures";

type Vec = [number, number, number];

/** Schild aus flüssigem Glas: heller Verlauf, Lichtkante oben, immer zum Betrachter gedreht. */
export function Plate({ lines, position, height = 0.3, danger }: { lines: string[]; position: Vec; height?: number; danger?: boolean }) {
  const h = 64 + 44 * (lines.length - 1) + 32;
  const w = useMemo(() => {
    const c = document.createElement("canvas").getContext("2d")!;
    return Math.ceil(Math.max(...lines.map((line, i) => { c.font = font(i); return c.measureText(line).width; })) + 72);
  }, [lines]);
  const texture = useCanvasTexture(w, h, (c) => {
    const glass = c.createLinearGradient(0, 0, 0, h);
    glass.addColorStop(0, "rgba(255,255,255,0.97)");
    glass.addColorStop(0.5, "rgba(240,246,255,0.86)");
    glass.addColorStop(1, "rgba(255,255,255,0.93)");
    c.fillStyle = glass;
    c.beginPath();
    c.roundRect(2, 2, w - 4, h - 4, Math.min(48, h / 2 - 2));
    c.fill();
    c.strokeStyle = "rgba(255,255,255,1)";
    c.lineWidth = 3;
    c.stroke();
    c.textAlign = "center";
    c.textBaseline = "middle";
    lines.forEach((line, i) => {
      c.font = font(i);
      c.fillStyle = danger ? "#a8322a" : i ? "#5a6070" : "#1d2430";
      c.fillText(line, w / 2, 50 + i * 44);
    });
  }, `${lines.join("|")}|${danger}`);
  const size = (height * h) / 96;
  return (
    <sprite position={position} scale={[(size * w) / h, size, 1]} renderOrder={5}>
      <spriteMaterial map={texture} depthWrite={false} />
    </sprite>
  );
}
const font = (i: number) => `${i ? 400 : 600} ${i ? 30 : 38}px system-ui, sans-serif`;

/** Ein Gegenstand, der sich anklicken lässt: hebt sich beim Zeigen und trägt sein Schild. */
export function Thing({ position, label, labelAt = [0, -0.5, 0.2], still, hovered, onHover, onClick, danger, children }: {
  position: Vec; label: string; labelAt?: Vec; still: boolean; hovered: boolean; onHover: (on: boolean) => void; onClick: () => void; danger?: boolean; children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    const want = hovered ? 1.16 : 1;
    g.scale.setScalar(g.scale.x + (want - g.scale.x) * (still ? 1 : 1 - Math.exp(-delta * 10)));
  });
  const over = (on: boolean) => (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(on); };
  return (
    <group position={position} onClick={(e) => { e.stopPropagation(); onClick(); }} onPointerOver={over(true)} onPointerOut={over(false)}>
      <group ref={ref}>{children}</group>
      <Plate lines={[label]} position={labelAt} danger={danger} />
    </group>
  );
}

/** Kiesel aus Glas, auf dem ein Zeichen sitzt */
export function Pebble({ tint = "#dbeafe" }: { tint?: string }) {
  return (
    <mesh scale={[1, 1, 0.42]}>
      <sphereGeometry args={[0.36, 32, 24]} />
      <meshPhysicalMaterial color={tint} transparent opacity={0.55} roughness={0.06} clearcoat={1} clearcoatRoughness={0.05} depthWrite={false} />
    </mesh>
  );
}

const Solid = ({ color, metal = 0 }: { color: string; metal?: number }) => <meshStandardMaterial color={color} roughness={metal ? 0.35 : 0.55} metalness={metal} />;

function Box({ size, position, color, turn = 0 }: { size: Vec; position: Vec; color: string; turn?: number }) {
  return (
    <mesh position={position} rotation-z={turn} castShadow>
      <boxGeometry args={size} />
      <Solid color={color} />
    </mesh>
  );
}

export function Gear() {
  return (
    <group>
      <mesh castShadow>
        <torusGeometry args={[0.24, 0.1, 16, 40]} />
        <Solid color="#c99b3f" metal={0.55} />
      </mesh>
      {/* Nabe: ein Klick in die Mitte soll nicht durch das Loch gehen */}
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.16, 0.16, 0.08, 24]} />
        <Solid color="#a87f2e" metal={0.55} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return <Box key={i} size={[0.15, 0.13, 0.14]} position={[0.37 * Math.cos(a), 0.37 * Math.sin(a), 0]} turn={a} color="#c99b3f" />;
      })}
    </group>
  );
}

/** Tür in der Wand; der Ursprung liegt unten in der Mitte. */
export function Door() {
  return (
    <group>
      <Box size={[1.16, 3.06, 0.08]} position={[0, 1.53, 0]} color="#efe6d6" />
      <Box size={[0.96, 2.92, 0.1]} position={[0, 1.46, 0.03]} color="#2f6f66" />
      {[2.2, 0.82].map((y) => <Box key={y} size={[0.66, 1.02, 0.04]} position={[0, y, 0.09]} color="#3a8277" />)}
      <mesh position={[-0.33, 1.45, 0.17]} castShadow>
        <sphereGeometry args={[0.08, 20, 16]} />
        <Solid color="#e0b85a" metal={0.6} />
      </mesh>
    </group>
  );
}

export function Pencil() {
  return (
    <group rotation-z={-Math.PI / 4} position-z={0.12}>
      <mesh castShadow><cylinderGeometry args={[0.085, 0.085, 0.42, 6]} /><Solid color="#f2b632" /></mesh>
      <mesh position-y={-0.29} rotation-x={Math.PI}><coneGeometry args={[0.085, 0.16, 6]} /><Solid color="#e9cfa4" /></mesh>
      <mesh position-y={-0.35} rotation-x={Math.PI}><coneGeometry args={[0.03, 0.06, 6]} /><Solid color="#333333" /></mesh>
      <mesh position-y={0.26}><cylinderGeometry args={[0.09, 0.09, 0.1, 16]} /><Solid color="#e27d8a" /></mesh>
    </group>
  );
}

export function OpenBook() {
  return (
    <group position-z={0.14} rotation-x={0.25}>
      {[-1, 1].map((s) => (
        <group key={s} rotation-y={-s * 0.3}>
          <Box size={[0.3, 0.38, 0.035]} position={[s * 0.15, 0, -0.02]} color="#2a5c8a" />
          <Box size={[0.27, 0.34, 0.035]} position={[s * 0.14, 0, 0.012]} color="#fbf8f0" />
          {[0.09, 0.02, -0.05].map((y) => <Box key={y} size={[0.17, 0.022, 0.005]} position={[s * 0.15, y, 0.033]} color="#9aa3b2" />)}
        </group>
      ))}
    </group>
  );
}

export function Bin() {
  return (
    <group position-z={0.14}>
      <mesh position-y={-0.04} castShadow><cylinderGeometry args={[0.17, 0.13, 0.34, 20]} /><Solid color="#c0453b" /></mesh>
      <mesh position-y={0.16}><cylinderGeometry args={[0.2, 0.2, 0.05, 20]} /><Solid color="#a8322a" /></mesh>
      <mesh position-y={0.2}><torusGeometry args={[0.06, 0.018, 8, 20, Math.PI]} /><Solid color="#a8322a" /></mesh>
    </group>
  );
}

export function Check() {
  return (
    <group position-z={0.16}>
      <Box size={[0.09, 0.22, 0.09]} position={[-0.11, -0.05, 0]} turn={Math.PI / 4} color="#2e9e6b" />
      <Box size={[0.09, 0.42, 0.09]} position={[0.08, 0.02, 0]} turn={-Math.PI / 4} color="#2e9e6b" />
    </group>
  );
}

export function Arrow({ left }: { left?: boolean }) {
  return (
    <group rotation-z={left ? Math.PI / 2 : -Math.PI / 2} position-z={0.14}>
      <mesh position-y={0.11} castShadow><coneGeometry args={[0.18, 0.24, 24]} /><Solid color="#3b6fd1" /></mesh>
      <mesh position-y={-0.1} castShadow><cylinderGeometry args={[0.07, 0.07, 0.2, 16]} /><Solid color="#3b6fd1" /></mesh>
    </group>
  );
}

/** Karteikasten für die Listenansicht */
export function Cards() {
  return (
    <group position-z={0.14}>
      {[0.14, 0.02, -0.1].map((y) => (
        <group key={y} position-y={y}>
          <Box size={[0.42, 0.085, 0.06]} position={[0, 0, 0]} color="#fbf8f0" />
          <Box size={[0.07, 0.05, 0.02]} position={[-0.14, 0, 0.04]} color="#1f6f64" />
          <Box size={[0.2, 0.022, 0.01]} position={[0.05, 0, 0.035]} color="#8d96a6" />
        </group>
      ))}
    </group>
  );
}

/** Stecker zum Verbinden mit Immich */
export function Plug() {
  return (
    <group position-z={0.14} rotation-z={-0.5}>
      <Box size={[0.3, 0.26, 0.14]} position={[0, -0.02, 0]} color="#1f6f64" />
      {[-0.07, 0.07].map((x) => <Box key={x} size={[0.045, 0.16, 0.045]} position={[x, 0.18, 0]} color="#c9ced6" />)}
      <mesh position-y={-0.23}><cylinderGeometry args={[0.04, 0.04, 0.18, 12]} /><Solid color="#333a44" /></mesh>
    </group>
  );
}
