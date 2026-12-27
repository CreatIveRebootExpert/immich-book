"use client";
import { memo, useDeferredValue, useEffect, useRef } from "react";
import { spreadLabel } from "@/lib/book/cover";
import { coverPages, facingIndex, pagePrint, pageSide, spreads, type Side } from "@/lib/book/geometry";
import type { Asset, Page, PrintSettings } from "@/lib/book/types";
import { PageLayer } from "../render/PageLayer";
import { addPages, deletePages, moveSpread } from "./actions";
import { goTo, useEditor } from "./store";

export const MiniPage = memo(function MiniPage({ page, facing, side, print, assets, scope }: { page: Page; facing?: Page | null; side: Side; print: PrintSettings; assets: Record<string, Asset>; scope: string }) {
  return (
    <svg viewBox={`0 0 ${print.width} ${print.height}`} className="block h-full max-w-full bg-white" style={{ aspectRatio: `${print.width}/${print.height}` }} aria-hidden>
      <g pointerEvents="none"><PageLayer page={page} facing={facing} side={side} print={print} assets={assets} size="thumb" scope={scope} /></g>
    </svg>
  );
});

export function PageStrip() {
  const live = useEditor((s) => s.doc);
  const assets = useEditor((s) => s.assets);
  const active = useEditor((s) => s.page);
  // Die Leiste darf beim Ziehen hinterherhinken, damit die Arbeitsfläche flüssig bleibt.
  const doc = useDeferredValue(live);
  const current = useRef<HTMLButtonElement>(null);
  const spread = spreads(live.pages.length, !!live.print.cover).findIndex((s) => s.includes(active));
  useEffect(() => { current.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [spread]);
  const n = live.print.pageMultiple;
  return (
    <footer className="flex shrink-0 items-stretch gap-2 border-t border-line bg-panel px-3 py-2">
      <ol className="flex min-w-0 flex-1 gap-3 overflow-x-auto pb-1" aria-label="Seiten">
        {spreads(doc.pages.length, !!doc.print.cover).map((pair, i) => (
          <li key={doc.pages[(pair[0] ?? pair[1])!].id} className="shrink-0 [content-visibility:auto] [contain-intrinsic-size:9rem_5.5rem]">
            <button ref={i === spread ? current : undefined} className={`flex h-16 cursor-pointer overflow-hidden rounded border-2 ${i === spread ? "border-accent" : "border-line"}`} aria-current={i === spread} aria-label={doc.print.cover && i === 0 ? "Umschlag" : `Seite ${spreadLabel(doc.print, pair).replace("–", " und ")}`} onClick={() => goTo((pair[0] ?? pair[1])!)}>
              {pair.map((p) => p !== null && <MiniPage key={doc.pages[p].id} page={doc.pages[p]} facing={doc.pages[facingIndex(doc.pages.length, p, !!doc.print.cover) ?? -1]} side={pageSide(p)} print={pagePrint(doc.print, p)} assets={assets} scope="s" />)}
            </button>
            <span className="block text-center text-xs text-muted">{spreadLabel(doc.print, pair)}</span>
          </li>
        ))}
      </ol>
      <div className="grid shrink-0 grid-cols-2 content-center gap-1.5">
        <button className="btn" onClick={() => addPages(active)}>{n} Seiten einfügen</button>
        <button className="btn btn-danger" disabled={active < coverPages(live.print) || live.pages.length - n < coverPages(live.print) + 2} onClick={() => deletePages(active)}>{n} Seiten entfernen</button>
        <button className="btn" onClick={() => moveSpread(active, -1)}>Nach vorn</button>
        <button className="btn" onClick={() => moveSpread(active, 1)}>Nach hinten</button>
      </div>
    </footer>
  );
}
