"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { spreads } from "@/lib/book/geometry";
import type { ShelfBook } from "@/lib/library";
import { Block, GUTTER, Sheet, dip, direction, type Face, type Pose } from "./Sheet";
import { coverSlices, sheetUrl, useSpineTexture } from "./spine";
import { useCanvasTexture, useTextures, type Slice } from "./textures";

const H = 3;
/** Stärke eines Deckels und sein Überstand über den Buchblock */
const BOARD = 0.07;
const SQUARE = 0.11;
const CLOSED_TURN = 0.45;
/** Um so viel fehlt dem aufgeschlagenen Buch zur ganz flachen Lage */
const SPREAD = 0.56;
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
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const k = H / book.print.height;
  const w = book.print.width * k;
  const cw = Math.max(book.print.cover ? book.width * k : 0, w + SQUARE);
  const ch = Math.max(book.print.cover ? book.height * k : 0, H + 2 * SQUARE);
  const thick = Math.min(0.42, Math.max(0.3, last * 0.008));
  /** Auflage: die Unterseite des Buchblocks */
  const base = -thick / 2;
  const slices = coverSlices(book);

  /** Lage aller Teile an der Stelle `x` im Buch und wie weit die Deckel umgeschlagen sind */
  const at = (x: number) => {
    const q = Math.min(1, Math.max(0, last > 1 ? (x - 1) / (last - 1) : x - 0.5));
    // Zugeklappt liegen die Seiten flach aufeinander.
    const open = Math.min(1, Math.max(0, Math.min(x, max - x)));
    // Die schwerere Hälfte liegt auf, die leichtere steht schräg; in der Buchmitte beide gleich.
    const weight = q * q * (3 - 2 * q);
    const tiltLeft = SPREAD * open * (1 - weight);
    const tiltRight = SPREAD * open * weight;
    const left = GUTTER + thick * q;
    const right = GUTTER + thick * (1 - q);
    return {
      left,
      right,
      tiltLeft,
      tiltRight,
      hinge: base + Math.max(left * Math.cos(tiltLeft), right * Math.cos(tiltRight)),
      open,
      front: Math.min(1, Math.max(0, x)),
      back: Math.min(1, Math.max(0, x - last)),
    };
  };

  useFrame((frame, delta) => {
    const { x, busy } = motion.advance(delta);
    const a = Math.min(max, Math.floor(x + 1e-4));
    const moving = x - a > 1e-4;
    if (a !== state.a || moving !== state.moving) setState({ a, moving });

    // Zugeklappt liegt das Buch in der Mitte und zeigt seinen Rücken.
    const { front, back } = at(x);
    const g = whole.current!;
    g.position.x = ((back - (1 - front)) * cw) / 2;
    g.rotation.y = (1 - front - back) * CLOSED_TURN;
    if (busy) frame.invalidate();
  });

  // Das aufgeschlagene Buch soll in jedes Fensterformat passen.
  useEffect(() => {
    const t = Math.tan((FOV * Math.PI) / 360);
    const distance = Math.max((ch * 1.6) / (2 * t), (2 * cw * 1.18) / (2 * t * (size.width / size.height)));
    // schräg von unten: So sieht man Schnittkante und Rücken, und die angehobene Hälfte kommt einem entgegen
    const rise = cw * 0.12;
    camera.position.set(distance * 0.13, -distance * 0.6, distance * 0.79 + rise);
    camera.lookAt(0, 0, rise);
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
  const lying = (t: 0 | 1) => (): Pose => ({ ...at(motion.position.current), t, curl: 0 });
  const turning = (index: number) => (): Pose => ({ ...at(motion.position.current), t: Math.min(1, Math.max(0, motion.position.current - index)), curl: 0.9 });

  return (
    <group ref={whole}>
      <Shadow width={cw} height={ch} z={base - BOARD - 0.12} />
      <Board w={cw} h={ch} color={book.colors.cover} pose={() => at(motion.position.current)} side={1}
        outer={wrap(slices.front)} inner={endpaper} />
      <Board w={cw} h={ch} color={book.colors.cover} pose={() => at(motion.position.current)} side={-1}
        outer={wrap(slices.back)} inner={endpaper} />
      {hasLeft && <><Block side={-1} w={w} h={H} pose={lying(1)} />{a <= last && <Sheet w={w} h={H} pose={lying(1)} back={page(left)} />}</>}
      {hasRight && <><Block side={1} w={w} h={H} pose={lying(0)} /><Sheet w={w} h={H} pose={lying(0)} front={page(right)} /></>}
      {moving && a >= 1 && a < last && <Sheet key={a} w={w} h={H} offset={0.006} pose={turning(a)} front={page(shown(a - 1)[1])} back={page(shown(a)[0])} />}
      <Spine book={book} height={ch} block={H} depth={thick + 2 * BOARD} pose={() => at(motion.position.current)} texture={slices.spine ? textures.get(cover) ?? null : null} slice={slices.spine} />
    </group>
  );
}

type Layout = Omit<Pose, "t" | "curl"> & { front: number; back: number };

/**
 * Wo ein Deckel am Gelenk hängt: sein Winkel und der Abstand seiner Mitte, quer zur Richtung gemessen.
 * Er liegt hinter seinem Stapel, solange er unter ihm ist, und auf der obersten Seite, wenn er zugeklappt ist.
 */
function boardAt(side: 1 | -1, p: Layout) {
  const pose = { ...p, t: 0, curl: 0 };
  const [from, to] = [direction(1, pose), direction(-1, pose)];
  const closed = BOARD / 2 + 0.004;
  if (side > 0) return { angle: p.front * to, offset: closed + p.front * (p.left + BOARD / 2 - closed) };
  const under = p.right + BOARD / 2;
  return { angle: from + p.back * (to - from), offset: -(under + p.back * (closed - under)) };
}

const darker = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;

/**
 * Harter Deckel, um das Gelenk drehbar. `side` 1 ist der vordere, -1 der hintere.
 * `outer` ist die Außenseite mit dem Umschlagbild.
 */
function Board({ w, h, color, pose, side, outer, inner }: { w: number; h: number; color: string; pose: () => Layout; side: 1 | -1; outer: Face; inner: Face }) {
  const ref = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const slice = outer.slice;
  // Bei einem Umschlagbogen nur den Teil dieses Deckels zeigen
  const image = useMemo(() => {
    if (!outer.texture) return null;
    const t = outer.texture.clone();
    if (slice) { t.offset.set(slice[0], 0); t.repeat.set(slice[1] - slice[0], 1); }
    return t;
  }, [outer.texture, slice?.[0], slice?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => image?.dispose(), [image]);
  const update = () => {
    const p = pose();
    const { angle, offset } = boardAt(side, p);
    ref.current!.rotation.y = -angle;
    ref.current!.position.z = p.hinge;
    body.current!.position.z = offset;
  };
  useLayoutEffect(update);
  useFrame(update);
  const edge = darker(color, 0.72);
  const face = (i: number, outside: boolean) => <meshBasicMaterial key={outside ? image?.uuid ?? `leer${i}` : `innen${i}`} attach={`material-${i}`} map={outside ? image : null} color={outside ? (image ? "#ffffff" : outer.color) : color} />;
  return (
    <group ref={ref}>
      <group ref={body}>
      <mesh position={[w / 2, 0, 0]}>
        <boxGeometry args={[w, h, BOARD]} />
        {[0, 1, 2, 3].map((i) => <meshBasicMaterial key={i} attach={`material-${i}`} color={edge} />)}
        {face(4, side > 0)}
        {face(5, side < 0)}
      </mesh>
      {/* Spiegel: das Vorsatzpapier lässt ringsum den eingeschlagenen Bezug frei */}
      <mesh position={[w / 2 - 0.02, 0, -side * (BOARD / 2 + 0.001)]} rotation-y={side > 0 ? Math.PI : 0}>
        <planeGeometry args={[w - 0.12, h - 0.12]} />
        <meshBasicMaterial color={darker(inner.color, 0.95)} />
      </mesh>
      </group>
    </group>
  );
}

const ARC = 24;
/** Breite des Kapitalbands */
const BAND = 0.08;

/**
 * Querschnitt des Rückens: ein Bogen von der Außenkante des vorderen Deckels zu der des hinteren,
 * gewölbt von beiden Hälften weg.
 */
function spineCurve(p: Layout) {
  const front = boardAt(1, p);
  const back = boardAt(-1, p);
  const edge = (angle: number, offset: number) => new THREE.Vector2(-Math.sin(angle) * offset, p.hinge + Math.cos(angle) * offset);
  const a = edge(front.angle, front.offset + BOARD / 2);
  const b = edge(back.angle, back.offset - BOARD / 2);
  const chord = b.clone().sub(a);
  const out = new THREE.Vector2(chord.y, -chord.x);
  const away = new THREE.Vector2(-Math.cos(front.angle) - Math.cos(back.angle), -Math.sin(front.angle) - Math.sin(back.angle));
  if (out.dot(away) < 0) out.negate();
  return Array.from({ length: ARC + 1 }, (_, i) => a.clone().addScaledVector(chord, i / ARC).addScaledVector(out, 0.42 * Math.sin((Math.PI * i) / ARC)));
}

/** Rücken außen, darin an Kopf und Fuß der Schnitt durch die Bindung mit dem Kapitalband */
function shapeSpine(outer: THREE.BufferGeometry, ends: THREE.BufferGeometry, bands: THREE.BufferGeometry, height: number, block: number, p: Layout) {
  const curve = spineCurve(p);
  const fold = new THREE.Vector2(0, p.hinge - dip(0, p.open));
  // Ein Punkt der Kurve, um `by` zum Falz hin eingerückt
  const inset = (v: THREE.Vector2, by: number) => v.clone().addScaledVector(fold.clone().sub(v).normalize(), Math.min(by, v.distanceTo(fold)));
  const pos = outer.attributes.position;
  const color = outer.attributes.color;
  curve.forEach((v, i) => {
    const shade = 0.68 + 0.32 * Math.sin((Math.PI * i) / ARC);
    for (const k of [i, i + ARC + 1]) {
      pos.setXYZ(k, v.x, k === i ? height / 2 : -height / 2, v.y);
      color.setXYZ(k, shade, shade, shade);
    }
    const [skin, band] = [inset(v, BOARD * 0.6), inset(v, BOARD * 0.6 + BAND)];
    for (const [end, y] of [block / 2, -block / 2].entries()) {
      ends.attributes.position.setXYZ(end * (ARC + 2) + i, skin.x, y, skin.y);
      const lift = y + Math.sign(y) * 0.004;
      bands.attributes.position.setXYZ((end * 2) * (ARC + 1) + i, skin.x, lift, skin.y);
      bands.attributes.position.setXYZ((end * 2 + 1) * (ARC + 1) + i, band.x, lift, band.y);
    }
  });
  for (const [end, y] of [block / 2, -block / 2].entries()) ends.attributes.position.setXYZ(end * (ARC + 2) + ARC + 1, fold.x, y, fold.y);
  for (const g of [outer, ends, bands]) g.attributes.position.needsUpdate = true;
  color.needsUpdate = true;
}

function endGeometry() {
  const g = new THREE.BufferGeometry();
  const index: number[] = [];
  for (let end = 0; end < 2; end++) {
    const o = end * (ARC + 2);
    for (let i = 0; i < ARC; i++) index.push(o + ARC + 1, o + i, o + i + 1);
  }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ARC + 2) * 6), 3));
  g.setIndex(index);
  return g;
}

function bandGeometry() {
  const g = new THREE.BufferGeometry();
  const index: number[] = [];
  const uv: number[] = [];
  for (let strip = 0; strip < 4; strip++) for (let i = 0; i <= ARC; i++) uv.push(i / ARC, strip % 2);
  for (let end = 0; end < 2; end++) {
    const o = end * 2 * (ARC + 1);
    for (let i = 0; i < ARC; i++) index.push(o + i, o + i + ARC + 1, o + i + 1, o + i + 1, o + i + ARC + 1, o + i + ARC + 2);
  }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ARC + 1) * 12), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Gerundeter Rücken unter dem Falz, mit Kapitalband */
function Spine({ book, height, block, depth, pose, texture, slice }: { book: ShelfBook; height: number; block: number; depth: number; pose: () => Layout; texture: THREE.Texture | null; slice: Slice | null }) {
  const drawn = useSpineTexture(book, depth, height);
  const own = useMemo(() => {
    if (!texture || !slice) return null;
    const t = texture.clone();
    t.offset.set(slice[0], 0);
    t.repeat.set(slice[1] - slice[0], 1);
    return t;
  }, [texture, slice]);
  useEffect(() => () => own?.dispose(), [own]);
  const stripes = useCanvasTexture(128, 4, (c) => {
    for (let x = 0; x < 128; x += 8) {
      c.fillStyle = x % 16 ? "#f1ead9" : darker(book.colors.cover, 0.85);
      c.fillRect(x, 0, 8, 4);
    }
  }, `kapital-${book.colors.cover}`);
  const [outer, ends, bands] = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1, ARC, 1);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - (i % (ARC + 1)) / ARC);
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3));
    return [g, endGeometry(), bandGeometry()];
  }, []);
  useEffect(() => () => { outer.dispose(); ends.dispose(); bands.dispose(); }, [outer, ends, bands]);
  const update = () => shapeSpine(outer, ends, bands, height, block, pose());
  useLayoutEffect(update);
  useFrame(update);
  return (
    <>
      <mesh geometry={outer} frustumCulled={false}>
        <meshBasicMaterial key={own?.uuid ?? drawn.uuid} vertexColors map={own ?? drawn} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={ends} frustumCulled={false}>
        <meshBasicMaterial color="#e4ddcc" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={bands} frustumCulled={false}>
        <meshBasicMaterial map={stripes} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

/** Weicher Schatten unter dem Buch */
function Shadow({ width, height, z }: { width: number; height: number; z: number }) {
  const texture = useCanvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, "rgba(30,40,60,0.32)");
    g.addColorStop(1, "rgba(30,40,60,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }, "schatten");
  return (
    <mesh position={[0, -0.12, z]}>
      <planeGeometry args={[width * 2.7, height * 1.4]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  );
}
