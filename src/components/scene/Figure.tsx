"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import type { ShelfBook } from "@/lib/library";
import { useCanvasTexture } from "./textures";

export type FigureState = "waiting" | "ready" | "busy";
type Angles = [number, number, number];
/** Gelenkwinkel: rechts und links aus Sicht der Figur */
type Pose = { turn: number; head: Angles; rightShoulder: Angles; rightElbow: Angles; leftShoulder: Angles; leftElbow: Angles };

function pose(state: FigureState, t: number): Pose {
  if (state === "waiting") {
    const shrug = Math.sin(t * 1.3) * 0.08;
    return { turn: 0.45, head: [0.05, Math.sin(t * 0.6) * 0.25, 0.18], rightShoulder: [-0.25, 0, -0.45 - shrug], rightElbow: [-1.5, 0, -0.2], leftShoulder: [-0.25, 0, 0.45 + shrug], leftElbow: [-1.5, 0, 0.2] };
  }
  if (state === "busy") {
    const page = Math.sin(t * 2.2) * 0.04;
    return { turn: 0.55, head: [0.42 + page, -0.05, 0], rightShoulder: [-0.45, 0, 0.12], rightElbow: [-1.25 + page, 0, 0.12], leftShoulder: [-0.45, 0, -0.12], leftElbow: [-1.25 - page, 0, -0.12] };
  }
  // Überlegen: meist die Hand am Kinn, zwischendurch ein Griff Richtung Regal
  const reach = t % 11 > 7.5;
  const tap = Math.sin(t * 7) * (t % 4 < 1.2 ? 0.09 : 0);
  return {
    turn: reach ? 2.35 : 0.95 + Math.sin(t * 0.35) * 0.35,
    head: reach ? [-0.2, 0, 0] : [-0.05, Math.sin(t * 0.8) * 0.3, 0.12],
    rightShoulder: reach ? [-2.1, 0, -0.1] : [-0.85, 0, 0.4], rightElbow: reach ? [-0.25, 0, 0] : [-2.3 + tap, 0, 0.5],
    leftShoulder: [-0.25, 0, -0.1], leftElbow: reach ? [-0.2, 0, 0] : [-0.5, 0, -1.25],
  };
}

const WOOD = "#c99a63";
const JOINT = "#8f6a42";
function Limb({ length, radius }: { length: number; radius: number }) {
  return (
    <mesh position={[0, -length / 2, 0]} castShadow>
      <capsuleGeometry args={[radius, length - radius * 2, 4, 12]} />
      <meshStandardMaterial color={WOOD} roughness={0.6} />
    </mesh>
  );
}
function Ball({ radius, position, color = JOINT, scale }: { radius: number; position?: Angles; color?: string; scale?: Angles }) {
  return (
    <mesh position={position} scale={scale} castShadow>
      <sphereGeometry args={[radius, 20, 16]} />
      <meshStandardMaterial color={color} roughness={0.55} />
    </mesh>
  );
}

/** Gliederpuppe aus Holz: der KI-Agent. `book` hält sie in den Händen. */
export function Figure({ state, book, position, still, hovered, onHover, onClick, onBook }: {
  state: FigureState; book: ShelfBook | null; position: Angles; still: boolean; hovered: boolean;
  onHover: (on: boolean) => void; onClick: () => void; onBook: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const chest = useRef<THREE.Group>(null);
  const mark = useRef<THREE.Sprite>(null);
  const joints = { rightShoulder: useRef<THREE.Group>(null), rightElbow: useRef<THREE.Group>(null), leftShoulder: useRef<THREE.Group>(null), leftElbow: useRef<THREE.Group>(null) };
  const started = useRef(false);
  useFrame(({ clock }, delta) => {
    const t = still ? 0 : clock.elapsedTime;
    const p = pose(state, t);
    const k = still || !started.current ? 1 : 1 - Math.exp(-delta * 5);
    started.current = true;
    const turn = (g: THREE.Group | null, [x, y, z]: Angles) => {
      if (!g) return;
      g.rotation.x += (x - g.rotation.x) * k;
      g.rotation.y += (y - g.rotation.y) * k;
      g.rotation.z += (z - g.rotation.z) * k;
    };
    turn(root.current, [0, p.turn, 0]);
    turn(head.current, p.head);
    for (const name of Object.keys(joints) as (keyof typeof joints)[]) turn(joints[name].current, p[name]);
    if (chest.current) chest.current.scale.z = 1 + Math.sin(t * 1.8) * 0.025;
    if (mark.current) mark.current.position.y = 3.45 + Math.sin(t * 2) * 0.06;
  });
  const question = useCanvasTexture(128, 128, (c) => {
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(64, 64, 58, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#1f6f64";
    c.font = "bold 84px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("?", 64, 70);
  }, "frage");
  const over = (on: boolean) => (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(on); };
  const arm = (side: -1 | 1) => (
    <group ref={side < 0 ? joints.rightShoulder : joints.leftShoulder} position={[side * 0.36, 2.34, 0]}>
      <Ball radius={0.11} />
      <Limb length={0.55} radius={0.085} />
      <group ref={side < 0 ? joints.rightElbow : joints.leftElbow} position={[0, -0.55, 0]}>
        <Ball radius={0.085} />
        <Limb length={0.5} radius={0.072} />
        <Ball radius={0.1} position={[0, -0.53, 0]} color={WOOD} scale={[0.85, 1.15, 0.7]} />
      </group>
    </group>
  );
  return (
    <group position={position}>
      {/* Lichtkreis unter der Figur, wenn der Zeiger darauf steht */}
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={hovered}>
        <ringGeometry args={[0.55, 0.72, 40]} />
        <meshBasicMaterial color="#fff3c4" />
      </mesh>
      <group ref={root} onClick={(e) => { e.stopPropagation(); onClick(); }} onPointerOver={over(true)} onPointerOut={over(false)}>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.16, 1.45, 0]} rotation={[0, 0, side * 0.04]}>
            <Ball radius={0.11} />
            <Limb length={0.72} radius={0.105} />
            <group position={[0, -0.72, 0]}>
              <Ball radius={0.095} />
              <Limb length={0.68} radius={0.085} />
              <mesh position={[0, -0.68, 0.07]} castShadow>
                <boxGeometry args={[0.2, 0.1, 0.34]} />
                <meshStandardMaterial color={JOINT} roughness={0.6} />
              </mesh>
            </group>
          </group>
        ))}
        <Ball radius={0.22} position={[0, 1.52, 0]} color={WOOD} scale={[1.1, 0.75, 0.8]} />
        <Ball radius={0.11} position={[0, 1.72, 0]} />
        <group ref={chest}>
          <mesh position={[0, 2.12, 0]} scale={[1, 1, 0.68]} castShadow>
            <cylinderGeometry args={[0.32, 0.2, 0.62, 20]} />
            <meshStandardMaterial color={WOOD} roughness={0.6} />
          </mesh>
          <Ball radius={0.32} position={[0, 2.42, 0]} color={WOOD} scale={[1, 0.34, 0.68]} />
        </group>
        <Ball radius={0.09} position={[0, 2.54, 0]} />
        <group ref={head} position={[0, 2.6, 0]}>
          <Ball radius={0.25} position={[0, 0.22, 0]} color={WOOD} scale={[0.92, 1.08, 0.95]} />
          <Ball radius={0.05} position={[0, 0.18, 0.24]} />
          {[-1, 1].map((side) => <Ball key={side} radius={0.028} position={[side * 0.085, 0.27, 0.215]} color="#3a2a1c" />)}
        </group>
        {arm(-1)}
        {arm(1)}
        {book && <HeldBook book={book} onClick={onBook} />}
      </group>
      <sprite ref={mark} position={[0, 3.45, 0]} scale={[0.5, 0.5, 1]} visible={state === "waiting"}>
        <spriteMaterial map={question} />
      </sprite>
    </group>
  );
}

/** Aufgeschlagenes Buch in den Händen */
function HeldBook({ book, onClick }: { book: ShelfBook; onClick: () => void }) {
  const w = Math.min(0.55, book.width / 600);
  const h = Math.min(0.6, book.height / 600);
  return (
    <group position={[0, 1.98, 0.6]} rotation={[0.75, 0, 0]} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {[-1, 1].map((side) => (
        <group key={side} rotation={[0, -side * 0.22, 0]}>
          <mesh position={[side * w / 2, 0, 0]} castShadow>
            <boxGeometry args={[w, h, 0.04]} />
            <meshStandardMaterial color={book.colors.cover} />
          </mesh>
          <mesh position={[side * w * 0.49, 0, -0.03]}>
            <boxGeometry args={[w * 0.92, h * 0.92, 0.03]} />
            <meshStandardMaterial color={book.colors.paper} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
