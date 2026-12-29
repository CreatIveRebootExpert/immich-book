"use client";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { FORMATS } from "@/lib/book/presets";
import type { ShelfBook } from "@/lib/library";
import { DeleteProject } from "../DeleteProject";
import { Figure, type FigureState } from "./Figure";
import { coverSlices, sheetUrl, useSpineTexture } from "./spine";
import { useReducedMotion } from "./support";
import { useCanvasTexture, useTextures } from "./textures";

type Vec = [number, number, number];
const SHELF = { x: 0.65, width: 7, z: -2.4, depth: 1.4 };
/** Fachböden in der Reihenfolge, in der sie sich füllen: zuerst auf Augenhöhe */
const ROWS = [2.15, 3.95, 0.35];
const TABLE = { x: 0.65, y: 1.02, z: 1.15, width: 7, depth: 1.45 };
const FIGURE: Vec = [-3.75, 0, -0.55];

type Slot = { book: ShelfBook; size: Vec; position: Vec };
/** Verteilt die Bücher auf die Böden; was nicht passt, kommt ins nächste Regal. */
function arrange(books: ShelfBook[]): Slot[][] {
  const shelves: Slot[][] = [[]];
  let row = 0, x = 0;
  for (const book of books) {
    const size: Vec = [Math.min(0.42, Math.max(0.2, book.spine / 55)), Math.min(1.6, book.height / 195), Math.min(1.25, book.width / 210)];
    if (x + size[0] > SHELF.width - 0.3) { x = 0; row++; }
    if (row === ROWS.length) { shelves.push([]); row = 0; }
    shelves.at(-1)!.push({ book, size, position: [SHELF.x - SHELF.width / 2 + 0.15 + x + size[0] / 2, ROWS[row] + size[1] / 2, SHELF.z + (SHELF.depth - size[2]) / 2 - 0.05] });
    x += size[0] + 0.03;
  }
  return shelves;
}

export default function Room({ books, held, connected, hasAccess, onAgent }: { books: ShelfBook[]; held: string | null; connected: boolean; hasAccess: boolean; onAgent: () => void }) {
  const router = useRouter();
  const still = useReducedMotion();
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<{ id: string; text: string } | null>(null);
  const [wantedShelf, setShelf] = useState(0);
  const [ready, setReady] = useState(false);
  const shelves = useMemo(() => arrange(books), [books]);
  const shelf = Math.min(wantedShelf, shelves.length - 1);
  const chosen = books.find((b) => b.id === selected);
  const inHand = books.find((b) => b.id === held && b.id !== selected) ?? null;
  const state: FigureState = books.some((b) => b.id === held) ? "busy" : hasAccess ? "ready" : "waiting";
  const agentLabel = `KI-Agent: ${state === "busy" ? "arbeitet an einem Buch" : state === "ready" ? "überlegt, welches Buch" : "wartet auf einen Zugang"}`;
  const pointing = (id: string, text: string) => (on: boolean) => setHover((h) => (on ? { id, text } : h?.id === id ? null : h));

  useEffect(() => { document.body.style.cursor = hover ? "pointer" : ""; return () => { document.body.style.cursor = ""; }; }, [hover]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setSelected(null); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);

  const select = (id: string) => {
    setSelected(id);
    const at = shelves.findIndex((s) => s.some((x) => x.book.id === id));
    if (at >= 0) setShelf(at);
  };
  const open = (format: string) => router.push(`/projects/new?format=${format}`);
  const sr = "btn sr-only focus:not-sr-only focus:pointer-events-auto focus:!inline-flex focus:!px-3 focus:!py-1.5";

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden" data-testid="room" data-figure={state} data-ready={ready ? 1 : 0}>
      <Canvas shadows="percentage" flat dpr={[1, 2]} frameloop={still ? "demand" : "always"} camera={{ fov: 32 }} onPointerMissed={() => setSelected(null)} aria-hidden="true">
        <Rig still={still} onReady={() => setReady(true)} />
        <Scenery />
        {shelves[shelf].map((slot) => (
          <Shelved key={slot.book.id} slot={slot} still={still} selected={slot.book.id === selected} hidden={slot.book.id === inHand?.id}
            hovered={hover?.id === slot.book.id} onHover={pointing(slot.book.id, slot.book.title)} onSelect={() => setSelected(slot.book.id)} />
        ))}
        <Table />
        {connected && FORMATS.map((f, i) => (
          <Blank key={f.id} format={f} x={TABLE.x + (i - (FORMATS.length - 1) / 2) * 0.96} still={still} hovered={hover?.id === f.id}
            onHover={pointing(f.id, `Neues Buch: ${f.name}`)} onClick={() => open(f.id)} />
        ))}
        <Figure state={state} book={inHand} position={FIGURE} still={still} hovered={hover?.id === "agent"}
          onHover={pointing("agent", agentLabel)} onClick={onAgent} onBook={() => inHand && select(inHand.id)} />
      </Canvas>

      <ul className="pointer-events-none absolute left-3 top-2 flex flex-col items-start gap-1" aria-label="Gegenstände im Raum">
        <li><button className={sr} onClick={onAgent} onFocus={() => setHover({ id: "agent", text: agentLabel })} onBlur={() => setHover(null)}>KI-Agent: MCP-Zugang</button></li>
        {books.map((b) => <li key={b.id}><button className={sr} onClick={() => select(b.id)}>Buch „{b.title}“</button></li>)}
        {connected && FORMATS.map((f) => <li key={f.id}><button className={sr} onClick={() => open(f.id)} onFocus={() => setHover({ id: f.id, text: `Neues Buch: ${f.name}` })} onBlur={() => setHover(null)}>Neues Buch im Format {f.name}</button></li>)}
      </ul>

      {hover && <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-panel/90 px-4 py-1.5 font-medium shadow" aria-hidden="true">{hover.text}</p>}
      {books.length === 0 && connected && <p className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-panel/90 px-4 py-1.5 shadow">Das Regal ist noch leer. Nimm dir ein Blanko vom Tisch.</p>}

      {chosen && (
        <aside className="card absolute right-4 top-3 w-64 space-y-3 p-4 shadow-lg" aria-label={`Buch ${chosen.title}`}>
          <div>
            <h2 className="text-lg font-semibold break-words">{chosen.title}</h2>
            <p className="text-muted">{chosen.inside} Seiten, {chosen.print.width} × {chosen.print.height} mm{chosen.print.cover && ", mit Umschlag"}<br />geändert {chosen.updated}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Link href={`/projects/${chosen.id}`} className="btn btn-primary">Bearbeiten</Link>
            <Link href={`/projects/${chosen.id}/preview`} className="btn">Durchblättern</Link>
            <DeleteProject key={chosen.id} id={chosen.id} />
            <button className="btn" onClick={() => setSelected(null)}>Zurück ins Regal</button>
          </div>
        </aside>
      )}

      {shelves.length > 1 && (
        <div className="absolute bottom-3 right-4 flex items-center gap-2 rounded-full bg-panel/90 p-1 shadow">
          <button className="btn" disabled={shelf === 0} onClick={() => { setSelected(null); setShelf(shelf - 1); }}>←</button>
          <span className="tabular-nums">Regal {shelf + 1} von {shelves.length}</span>
          <button className="btn" disabled={shelf === shelves.length - 1} onClick={() => { setSelected(null); setShelf(shelf + 1); }}>→</button>
        </div>
      )}
    </div>
  );
}

/** Feste Kamera, die den Raum ins Fenster einpasst und dem Zeiger ein wenig folgt. */
function Rig({ still, onReady }: { still: boolean; onReady: () => void }) {
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const home = useRef({ position: new THREE.Vector3(), target: new THREE.Vector3(0, 2.55, -0.7), wanted: new THREE.Vector3(), placed: "", told: false });
  useEffect(() => invalidate(), [size, invalidate]);
  useFrame(({ camera, pointer }, delta) => {
    const h = home.current;
    const t = Math.tan((32 * Math.PI) / 360);
    const distance = Math.max(3.15 / t, 4.75 / (t * (size.width / size.height))) + 1.2;
    h.position.set(0, 0.34, 0.94).multiplyScalar(distance).add(h.target);
    h.wanted.copy(h.position);
    if (!still) { h.wanted.x += pointer.x * 0.35; h.wanted.y += pointer.y * 0.18; }
    const key = `${size.width}x${size.height}`;
    if (h.placed === key && !still) camera.position.lerp(h.wanted, 1 - Math.exp(-delta * 3));
    else camera.position.copy(h.wanted);
    h.placed = key;
    camera.lookAt(h.target);
    if (!h.told) { h.told = true; onReady(); }
  });
  return null;
}

function Block({ size, position, color, rough = 0.8 }: { size: Vec; position: Vec; color: string; rough?: number }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={rough} />
    </mesh>
  );
}

/** Wand, Boden, Teppich, Regal, Pflanze und Licht */
function Scenery() {
  const top = ROWS[1] + 1.72;
  return (
    <>
      <color attach="background" args={["#d8c6ac"]} />
      <ambientLight intensity={1.5} color="#fff4e4" />
      <directionalLight position={[3.5, 8, 7]} intensity={1.5} color="#ffe9c6" castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={8} shadow-camera-bottom={-4} shadow-bias={-0.0004} />
      <mesh position={[0, 6, -3.2]} receiveShadow>
        <planeGeometry args={[60, 24]} />
        <meshStandardMaterial color="#d8c6ac" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[60, 30]} />
        <meshStandardMaterial color="#8e6a48" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.006, 0.4]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.9, 1, 1]} receiveShadow>
        <circleGeometry args={[2.6, 48]} />
        <meshStandardMaterial color="#7d3f3a" roughness={1} />
      </mesh>

      <Block size={[SHELF.width, top, 0.06]} position={[SHELF.x, top / 2, SHELF.z - SHELF.depth / 2]} color="#5d3f28" />
      {[-1, 1].map((side) => <Block key={side} size={[0.12, top, SHELF.depth]} position={[SHELF.x + side * (SHELF.width / 2 + 0.06), top / 2, SHELF.z]} color="#7a5233" />)}
      {[...ROWS, top].map((y) => <Block key={y} size={[SHELF.width + 0.24, 0.1, SHELF.depth]} position={[SHELF.x, y - 0.05, SHELF.z]} color="#8a5e3b" />)}

      <group position={[4.9, 0, -1.4]}>
        <mesh position={[0, 0.35, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.24, 0.7, 24]} />
          <meshStandardMaterial color="#b4623f" />
        </mesh>
        {[[0, 1.25, 0, 0.46], [-0.24, 1, 0.1, 0.3], [0.26, 1.02, -0.05, 0.32], [0.05, 1.68, 0.02, 0.28]].map(([x, y, z, r]) => (
          <mesh key={`${x}${y}`} position={[x, y, z]} castShadow>
            <icosahedronGeometry args={[r, 1]} />
            <meshStandardMaterial color="#4c7a4a" flatShading />
          </mesh>
        ))}
      </group>
    </>
  );
}

function Table() {
  const { x, y, z, width, depth } = TABLE;
  return (
    <group>
      <Block size={[width, 0.12, depth]} position={[x, y - 0.06, z]} color="#a87448" rough={0.6} />
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <Block key={`${a}${b}`} size={[0.13, y - 0.12, 0.13]} position={[x + a * (width / 2 - 0.2), (y - 0.12) / 2, z + b * (depth / 2 - 0.15)]} color="#8a5e3b" />))}
    </group>
  );
}

/** Ein Buch im Regal. Ausgewählt kommt es nach vorn und dreht sich mit der Titelseite zum Betrachter. */
function Shelved({ slot, selected, hovered, hidden, still, onHover, onSelect }: { slot: Slot; selected: boolean; hovered: boolean; hidden: boolean; still: boolean; onHover: (on: boolean) => void; onSelect: () => void }) {
  const { book, size, position } = slot;
  const ref = useRef<THREE.Group>(null);
  const placed = useRef(false);
  const spine = useSpineTexture(book, size[0], size[1]);
  const url = sheetUrl(book, "cover");
  const image = useTextures(selected ? [url] : []).get(url);
  // `cover` zeigt beim Umschlag den ganzen Bogen: nur die Titelseite verwenden
  const [from, to] = coverSlices(book).front;
  const front = useMemo(() => {
    if (!image) return null;
    const t = image.clone();
    t.offset.x = from;
    t.repeat.x = to - from;
    t.needsUpdate = true;
    return t;
  }, [image, from, to]);
  useEffect(() => () => front?.dispose(), [front]);

  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    const k = still || !placed.current ? 1 : 1 - Math.exp(-delta * 7);
    placed.current = true;
    const [x, y, z] = selected ? [0.65, 3.3, 1.3] : [position[0], position[1], position[2] + (hovered ? 0.22 : 0)];
    g.position.x += (x - g.position.x) * k;
    g.position.y += (y - g.position.y) * k;
    // erst aus dem Regal ziehen, dann drehen; beim Zurückstellen umgekehrt
    g.position.z += (z - g.position.z) * k;
    g.rotation.y += ((selected ? -Math.PI / 2 : 0) - g.rotation.y) * k;
    const s = selected ? Math.min(2, 2.7 / size[1]) : 1;
    g.scale.setScalar(g.scale.x + (s - g.scale.x) * k);
  });
  const over = (on: boolean) => (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(on); };
  return (
    <group ref={ref} visible={!hidden}>
      <mesh castShadow receiveShadow onClick={(e) => { e.stopPropagation(); if (!hidden) onSelect(); }} onPointerOver={over(true)} onPointerOut={over(false)}>
        <boxGeometry args={size} />
        {front ? <meshBasicMaterial key="bild" attach="material-0" map={front} /> : <meshStandardMaterial key="farbe" attach="material-0" color={book.colors.cover} />}
        <meshStandardMaterial attach="material-1" color={book.colors.cover} />
        <meshStandardMaterial attach="material-2" color="#efe9dc" />
        <meshStandardMaterial attach="material-3" color="#efe9dc" />
        <meshStandardMaterial attach="material-4" map={spine} roughness={0.7} />
        <meshStandardMaterial attach="material-5" color="#efe9dc" />
      </mesh>
    </group>
  );
}

/** Blanko auf dem Tisch: ein neues Buch in einem Druckformat */
function Blank({ format, x, hovered, still, onHover, onClick }: { format: (typeof FORMATS)[number]; x: number; hovered: boolean; still: boolean; onHover: (on: boolean) => void; onClick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const w = Math.min(0.82, format.width / 370);
  const d = Math.min(1, format.height / 370);
  const tilt = 0.6;
  const label = useCanvasTexture(w * 420, d * 420, (c, cw, ch) => {
    c.fillStyle = "#fbf9f4";
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = "#cfc8ba";
    c.lineWidth = 6;
    c.strokeRect(12, 12, cw - 24, ch - 24);
    c.fillStyle = "#1f6f64";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `${Math.min(cw, ch) * 0.42}px system-ui, sans-serif`;
    c.fillText("+", cw / 2, ch * 0.36);
    c.fillStyle = "#23262b";
    const name = format.name.replace("Quadrat ", "").replace("Groß ", "").replace(" hoch", " ↕").replace(" quer", " ↔");
    let size = cw * 0.19;
    c.font = `600 ${size}px system-ui, sans-serif`;
    size *= Math.min(1, (cw - 44) / c.measureText(name).width);
    c.font = `600 ${size}px system-ui, sans-serif`;
    c.fillText(name, cw / 2, ch * 0.72);
  }, format.id);
  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    const y = TABLE.y + (d / 2) * Math.sin(tilt) + 0.05 + (hovered ? 0.14 : 0);
    g.position.y += (y - g.position.y) * (still || !g.position.y ? 1 : 1 - Math.exp(-delta * 9));
  });
  const over = (on: boolean) => (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(on); };
  return (
    <group ref={ref} position={[x, 0, TABLE.z]} rotation={[tilt, 0, 0]}>
      <mesh castShadow onClick={(e) => { e.stopPropagation(); onClick(); }} onPointerOver={over(true)} onPointerOut={over(false)}>
        <boxGeometry args={[w, 0.09, d]} />
        <meshStandardMaterial attach="material-0" color="#efe9dc" />
        <meshStandardMaterial attach="material-1" color="#e2dbcb" />
        <meshBasicMaterial attach="material-2" map={label} />
        <meshStandardMaterial attach="material-3" color="#e2dbcb" />
        <meshStandardMaterial attach="material-4" color="#efe9dc" />
        <meshStandardMaterial attach="material-5" color="#e2dbcb" />
      </mesh>
    </group>
  );
}
