"use client";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

/** Bilder als Texturen. Geladen bleibt nur, was in der Liste steht; der Rest wird freigegeben. */
export function useTextures(urls: string[]): Map<string, THREE.Texture> {
  const invalidate = useThree((s) => s.invalidate);
  const [textures, setTextures] = useState(() => new Map<string, THREE.Texture>());
  const ref = useRef({ loaded: new Map<string, THREE.Texture>(), wanted: new Set<string>(), pending: new Set<string>() });
  const list = [...new Set(urls)].join("\n");
  useEffect(() => {
    const store = ref.current;
    store.wanted = new Set(list ? list.split("\n") : []);
    for (const [url, t] of store.loaded) if (!store.wanted.has(url)) { t.dispose(); store.loaded.delete(url); }
    const publish = () => { setTextures(new Map(store.loaded)); invalidate(); };
    for (const url of store.wanted) {
      if (store.loaded.has(url) || store.pending.has(url)) continue;
      store.pending.add(url);
      new THREE.TextureLoader().load(url, (t) => {
        store.pending.delete(url);
        if (!store.wanted.has(url)) return t.dispose();
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        store.loaded.set(url, t);
        publish();
      }, undefined, () => store.pending.delete(url));
    }
    publish();
  }, [list, invalidate]);
  useEffect(() => {
    const store = ref.current;
    return () => { store.wanted.clear(); store.loaded.forEach((t) => t.dispose()); store.loaded.clear(); };
  }, []);
  return textures;
}

/** Zeichnet eine Textur selbst, etwa für Buchrücken und Schilder. `deps` sagt, wann neu gezeichnet wird. */
export function useCanvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, deps: string) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(width));
    canvas.height = Math.max(2, Math.round(height));
    draw(canvas.getContext("2d")!, canvas.width, canvas.height);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
    // draw ist bei jedem Zeichnen neu; maßgeblich ist, was in deps steht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, deps]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

export type Slice = [from: number, to: number];
