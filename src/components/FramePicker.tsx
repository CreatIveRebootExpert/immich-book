"use client";
import { useId, type ReactNode } from "react";
import type { BookStyle, Frame } from "@/lib/book/schema";
import { FRAME_KINDS, FRAMES, makeFrame, type FrameKind } from "@/lib/design/frames";
import { frameNodes } from "@/lib/render/frames";
import { toReact } from "./render/react";

const W = 48, H = 38;
/** Kleines Bild eines Rahmens; die Breite ist übertrieben, sonst wäre in dieser Größe nichts zu erkennen. */
export function FrameIcon({ kind, style, id }: { kind: FrameKind; style: Pick<BookStyle, "colors">; id: string }) {
  const r = { x: 2, y: 2, w: W - 4, h: H - 4 }, plain = makeFrame(style, kind, r);
  const frame: Frame = { ...plain, width: plain.width * (kind === "scroll" ? 1.7 : 2.4) };
  return <>{frameNodes(r, frame, id).map((n, i) => toReact(n, i))}</>;
}
const Picture = () => <path d="M6 32L18 18L26 26L33 20L42 32Z" fill="#7fa39b" />;

type Extra<T> = { value: T; name: string; art?: "none" | "polaroid" | FrameKind };
/** Auswahl eines Rahmens; `extra` steht vor den Schmuckrahmen. */
export function FramePicker<T extends string>({ label, value, extra = [], style, disabled, onPick }: { label: string; value: T | FrameKind | null; extra?: Extra<T>[]; style: Pick<BookStyle, "colors">; disabled?: boolean; onPick: (v: T | FrameKind) => void }) {
  const id = useId().replace(/[^\w-]/g, "");
  const all: { value: T | FrameKind; name: string; art: Extra<T>["art"] }[] = [...extra.map((e) => ({ ...e, art: e.art })), ...FRAMES.map((k) => ({ value: k, name: FRAME_KINDS[k].name, art: k }))];
  const draw = (art: Extra<T>["art"], key: string): ReactNode => {
    if (art === "none") return <><rect x="4" y="4" width={W - 8} height={H - 8} fill="#b9d0ca" /><Picture /></>;
    if (art === "polaroid") return <><rect x="9" y="2" width="30" height="34" fill="#ffffff" stroke="#c9c5bd" strokeWidth="0.6" /><rect x="11" y="4" width="26" height="24" fill="#b9d0ca" /><path d="M11 28L19 17L25 23L30 19L37 28Z" fill="#7fa39b" /></>;
    return <><rect x="7" y="7" width={W - 14} height={H - 14} fill="#b9d0ca" /><path d="M8 30L18 18L26 26L33 20L40 30Z" fill="#7fa39b" />{art && <FrameIcon kind={art} style={style} id={`${id}-${key}`} />}</>;
  };
  return (
    <div role="group" aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(4.9rem,1fr))] gap-1.5">
      {all.map((o) => (
        <button key={o.value} type="button" disabled={disabled} aria-pressed={value === o.value} title={o.name} className="cursor-pointer rounded border border-line p-1 text-center hover:border-accent disabled:cursor-default disabled:opacity-40 aria-pressed:ring-2 aria-pressed:ring-accent" onClick={() => onPick(o.value)}>
          <svg viewBox={`0 0 ${W} ${H}`} className="block w-full rounded" style={{ background: style.colors.paper }} aria-hidden>{draw(o.art, o.value)}</svg>
          <span className="mt-1 block text-[0.7rem] leading-tight">{o.name}</span>
        </button>
      ))}
    </div>
  );
}
