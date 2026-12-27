"use client";
import { memo, useSyncExternalStore } from "react";
import { bleedRect } from "@/lib/book/geometry";
import { NO_EFFECTS } from "@/lib/book/schema";
import type { Asset, Background, Element, Page, PrintSettings } from "@/lib/book/types";
import { browserMetrics, fontVersion, subscribeFonts } from "@/lib/fonts/browser";
import { backgroundNodes, elementNode, type RenderContext } from "@/lib/render/page";
import { toReact } from "./react";

export type Size = "thumb" | "medium" | "large";
export const useFontVersion = () => useSyncExternalStore(subscribeFonts, fontVersion, () => 0);

export function imageUrl(assetId: string, size: Size, effects: object = {}) {
  const fx = Object.fromEntries(Object.entries(effects).filter(([k, v]) => v !== NO_EFFECTS[k as keyof typeof NO_EFFECTS]));
  const q = new URLSearchParams({ size });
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

/** Zeichnet eine Seite; jedes Element wird nur bei eigener Änderung neu berechnet. */
export function PageLayer({ page, print, assets, size, scope }: { page: Page; print: PrintSettings; assets: Record<string, Asset>; size: Size; scope: string }) {
  const fonts = useFontVersion();
  const bg = page.background;
  return (
    <>
      <BackgroundView bg={bg} pageId={page.id} print={print} asset={bg.type === "photo" ? assets[bg.assetId] : undefined} size={size} scope={scope} fonts={fonts} />
      {page.elements.map((el) => (
        <ElementView key={el.id} el={el} print={print} asset={el.type === "photo" && el.assetId ? assets[el.assetId] : undefined} size={size} scope={scope} fonts={el.type === "text" ? fonts : 0} />
      ))}
    </>
  );
}
