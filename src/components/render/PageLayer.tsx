"use client";
import { memo, useSyncExternalStore } from "react";
import { bleedRect, guestsFrom, type Side } from "@/lib/book/geometry";
import { NO_EFFECTS } from "@/lib/book/schema";
import type { Asset, Background, BookStyle, Element, Page, PrintSettings } from "@/lib/book/types";
import { browserMetrics, fontVersion, subscribeFonts } from "@/lib/fonts/browser";
import { backgroundNodes, elementNode, spineNodes, type RenderContext } from "@/lib/render/page";
import { toReact } from "./react";

export type Size = "thumb" | "medium" | "large";
export const useFontVersion = () => useSyncExternalStore(subscribeFonts, fontVersion, () => 0);

export function imageUrl(assetId: string, size: Size, effects: object = {}) {
  const fx = Object.fromEntries(Object.entries(effects).filter(([k, v]) => v !== NO_EFFECTS[k as keyof typeof NO_EFFECTS]));
  // v zählt hoch, wenn sich die Umrechnung ändert, sonst zeigt der Browser einen Tag lang die alten Bilder
  const q = new URLSearchParams({ size, v: "4" });
  if (Object.keys(fx).length) q.set("fx", JSON.stringify(fx));
  return `/api/assets/${assetId}/image?${q}`;
}
const context = (print: PrintSettings, asset: Asset | undefined, size: Size, scope: string): RenderContext => ({
  print, scope, metrics: browserMetrics, assets: asset ? { [asset.id]: asset } : {}, image: (id, fx) => ({ href: imageUrl(id, size, fx) }),
});

type Common = { print: PrintSettings; asset?: Asset; size: Size; scope: string; fonts: number };
const ElementView = memo(function ElementView({ el, print, asset, size, scope }: Common & { el: Element }) {
  return <>{toReact(elementNode(el, context(print, asset, size, scope)))}</>;
});
const BackgroundView = memo(function BackgroundView({ bg, pageId, print, asset, size, scope }: Common & { bg: Background; pageId: string }) {
  return <>{backgroundNodes(bg, bleedRect(print), context(print, asset, size, scope), pageId).map((n, i) => toReact(n, i))}</>;
});

/**
 * Zeichnet eine Seite; jedes Element wird nur bei eigener Änderung neu berechnet.
 * `facing` ist die Gegenseite, deren Elemente über den Falz hereinragen können.
 */
export function PageLayer({ page, facing, side, print, assets, size, scope }: { page: Page; facing?: Page | null; side: Side; print: PrintSettings; assets: Record<string, Asset>; size: Size; scope: string }) {
  const fonts = useFontVersion();
  const bg = page.background;
  const guests = facing ? guestsFrom(facing, side, print) : null;
  const shift = guests ? `translate(${guests.dx} 0)` : undefined;
  const views = (list: Element[], where: string) => list.map((el) => (
    <ElementView key={el.id} el={el} print={print} asset={el.type === "photo" && el.assetId ? assets[el.assetId] : undefined} size={size} scope={where} fonts={el.type === "text" || (el.type === "photo" && el.caption) ? fonts : 0} />
  ));
  return (
    <>
      <BackgroundView bg={bg} pageId={page.id} print={print} asset={bg.type === "photo" ? assets[bg.assetId] : undefined} size={size} scope={scope} fonts={fonts} />
      {guests && guests.below.length > 0 && <g transform={shift}>{views(guests.below, `${scope}-n`)}</g>}
      {views(page.elements, scope)}
      {guests && guests.above.length > 0 && <g transform={shift}>{views(guests.above, `${scope}-n`)}</g>}
    </>
  );
}

export const MiniPage = memo(function MiniPage({ page, facing, side, print, assets, scope }: { page: Page; facing?: Page | null; side: Side; print: PrintSettings; assets: Record<string, Asset>; scope: string }) {
  return (
    <svg viewBox={`0 0 ${print.width} ${print.height}`} className="block h-full max-w-full bg-white" style={{ aspectRatio: `${print.width}/${print.height}` }} aria-hidden>
      <g pointerEvents="none"><PageLayer page={page} facing={facing} side={side} print={print} assets={assets} size="thumb" scope={scope} /></g>
    </svg>
  );
});

/** Buchrücken des Umschlags; `print` sind die Vorgaben der Umschlagseiten. */
export function SpineLayer({ back, front, style, print, assets, size, scope }: { back: Page; front: Page; style: BookStyle; print: PrintSettings; assets: Record<string, Asset>; size: Size; scope: string }) {
  useFontVersion();
  return <>{spineNodes(back, front, style, { ...context(print, undefined, size, scope), assets }).map((n, i) => toReact(n, i))}</>;
}
