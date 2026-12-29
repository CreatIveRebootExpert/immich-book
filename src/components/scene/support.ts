"use client";
import { useSyncExternalStore } from "react";

let webgl: boolean | null = null;
function hasWebgl() {
  if (webgl === null) {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl;
}
const never = () => () => {};
/** null auf dem Server und beim ersten Zeichnen */
export const useWebgl = () => useSyncExternalStore<boolean | null>(never, hasWebgl, () => null);

function media(query: string) {
  return () => useSyncExternalStore(
    (l) => { const m = matchMedia(query); m.addEventListener("change", l); return () => m.removeEventListener("change", l); },
    () => matchMedia(query).matches,
    () => false,
  );
}
export const useReducedMotion = media("(prefers-reduced-motion: reduce)");
export const useNarrow = media("(max-width: 799px)");
