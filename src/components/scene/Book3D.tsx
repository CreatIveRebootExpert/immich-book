"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { spreads } from "@/lib/book/geometry";
import type { ShelfBook } from "@/lib/library";
import { Leaf, type Face } from "./Leaf";
import { coverSlices, sheetUrl, useSpineTexture } from "./spine";
import { useTextures, type Slice } from "./textures";

const H = 3;
const BOARD = 0.035;
const CLOSED_TURN = 0.45;
export const FOV = 22;

/** Doppelseiten des Innenteils; `null` ist die Innenseite eines Deckels. */
export function innerSpreads(book: ShelfBook) {
  const all = spreads(book.pageCount, !!book.print.cover);
  return book.print.cover ? all.slice(1) : all;
}

/** `advance` rückt das Buch um die vergangene Zeit weiter; `moving` sagt, ob weitere Bilder nötig sind. */
export type Motion = { position: RefObject<number>; advance: (delta: number) => { x: number; busy: boolean } };

export function Book3D({ book, motion, onReady }: { book: ShelfBook; motion: Motion; onReady?: (loaded: number) => void }) {
  const inner = useMemo(() => innerSpreads(book), [book]);
  const last = inner.length;
  const max = last + 1;
  const [state, setState] = useState({ a: 0, moving: false });
  const whole = useRef<THREE.Group>(null);
  const leftStack = useRef<THREE.Mesh>(null);
  const rightStack = useRef<THREE.Mesh>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const k = H / book.print.height;
  const w = book.print.width * k;
  const cw = book.print.cover ? book.width * k : w * 1.025;
  const ch = book.print.cover ? book.height * k : H * 1.025;
  const thick = Math.min(0.4, Math.max(0.04, last * 0.012));
  const slices = coverSlices(book);

  useFrame((frame, delta) => {
    const { x, busy } = motion.advance(delta);
    const a = Math.min(max, Math.floor(x + 1e-4));
    const moving = x - a > 1e-4;
    if (a !== state.a || moving !== state.moving) setState({ a, moving });

    // Zugeklappt liegt das Buch in der Mitte und zeigt seinen Rücken.
    const front = Math.max(0, 1 - x);
    const back = Math.max(0, x - last);
    const g = whole.current!;
    g.position.x = ((back - front) * w) / 2;
    g.rotation.y = (front - back) * CLOSED_TURN;
    const q = Math.min(1, Math.max(0, last > 1 ? (x - 1) / (last - 1) : x - 0.5));
    for (const [mesh, depth] of [[leftStack.current, thick * q], [rightStack.current, thick * (1 - q)]] as const) {
      if (!mesh) continue;
      mesh.scale.z = Math.max(0.001, depth);
      mesh.position.z = -mesh.scale.z / 2 - 0.002;
    }
    if (busy) frame.invalidate();
  });

  // Das aufgeschlagene Buch soll in jedes Fensterformat passen.
  useEffect(() => {
    const t = Math.tan((FOV * Math.PI) / 360);
    const distance = Math.max((ch * 1.2) / (2 * t), (2 * cw * 1.12) / (2 * t * (size.width / size.height)));
    camera.position.set(0, -distance * 0.28, distance * 0.96);
    camera.lookAt(0, 0, 0);
  }, [camera, size, cw, ch]);

  const { a, moving } = state;
  const shown = (i: number) => inner[i] ?? [null, null];
  const left = a >= 1 && a <= last ? shown(a - 1)[0] : null;
  const right = a === 0 ? shown(0)[1] : a <= last ? shown(moving ? a : a - 1)[1] : null;

  const near = [a - 2, a - 1, a, a + 1].flatMap((i) => inner[i] ?? []).filter((p): p is number => p !== null);
  const cover = sheetUrl(book, "cover");
  const urls = [cover, ...near.map((p) => sheetUrl(book, p))];
  const textures = useTextures(urls);
  const loaded = urls.filter((u) => textures.has(u)).length === new Set(urls).size;
  useEffect(() => onReady?.(loaded ? 1 : 0), [loaded, onReady]);

  const paper = book.colors.paper;
  const page = (index: number | null): Face => ({ color: paper, texture: index === null ? null : textures.get(sheetUrl(book, index)) ?? null });
  const wrap = (slice: Slice | null): Face => ({ color: book.colors.cover, slice: slice ?? undefined, texture: slice ? textures.get(cover) ?? null : null });
  const endpaper: Face = { color: paper, texture: null };

  const hasLeft = a >= 1;
  const hasRight = a < last || (a === last && !moving);
  const flat = (face: Face, x: number, key: string) => (
    <mesh position={[x, 0, -0.001]}>
      <planeGeometry args={[w, H]} />
      <meshBasicMaterial key={face.texture?.uuid ?? key} map={face.texture} color={face.texture ? "#ffffff" : face.color} />
    </mesh>
  );
  const board = (side: -1 | 1) => (
    <mesh position={[(side * cw) / 2, 0, -thick - BOARD / 2 - 0.004]}>
      <boxGeometry args={[cw, ch, BOARD]} />
      <meshBasicMaterial color={book.colors.cover} />
    </mesh>
  );
  const stack = (side: -1 | 1) => (
    <mesh ref={side < 0 ? leftStack : rightStack} position={[(side * w) / 2, 0, 0]}>
      <boxGeometry args={[w * 0.998, H * 0.998, 1]} />
      <meshBasicMaterial color="#d9d4c8" />
    </mesh>
  );

  return (
    <group ref={whole}>
      {hasLeft && <>{board(-1)}{stack(-1)}{a <= last && flat(page(left), -w / 2, "links")}</>}
      {hasRight && <>{board(1)}{stack(1)}{flat(page(right), w / 2, "rechts")}</>}
      {a === 0 && <Leaf w={cw} h={ch} position={motion.position} index={0} rigid front={wrap(slices.front)} back={endpaper} z={0.012} />}
      {moving && a >= 1 && a < last && <Leaf key={a} w={w} h={H} position={motion.position} index={a} front={page(shown(a - 1)[1])} back={page(shown(a)[0])} z={0.006} />}
      {((a === last && moving) || a > last) && <Leaf w={cw} h={ch} position={motion.position} index={last} rigid front={endpaper} back={wrap(slices.back)} z={0.012} />}
      {(a === 0 || a > last || (a === last && moving)) && <Spine book={book} height={ch} depth={thick + 2 * BOARD} side={a === 0 ? -1 : 1} texture={slices.spine ? textures.get(cover) ?? null : null} slice={slices.spine} />}
    </group>
  );
}

/** Rücken des zugeklappten Buchs, am Falz bei x = 0 */
function Spine({ book, height, depth, side, texture, slice }: { book: ShelfBook; height: number; depth: number; side: -1 | 1; texture: THREE.Texture | null; slice: Slice | null }) {
  const drawn = useSpineTexture(book, depth, height);
  const own = useMemo(() => {
    if (!texture || !slice) return null;
    const t = texture.clone();
    t.offset.set(slice[0], 0);
    t.repeat.set(slice[1] - slice[0], 1);
    return t;
  }, [texture, slice]);
  useEffect(() => () => own?.dispose(), [own]);
  return (
    <mesh position={[0, 0, -depth / 2 + BOARD / 2]} rotation-y={(side * Math.PI) / 2}>
      <planeGeometry args={[depth, height]} />
      <meshBasicMaterial key={own?.uuid ?? drawn.uuid} map={own ?? drawn} side={THREE.DoubleSide} />
    </mesh>
  );
}
