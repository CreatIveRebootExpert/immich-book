import { createElement, type ReactNode } from "react";
import type { Node } from "@/lib/render/nodes";

const NAMES: Record<string, string> = { class: "className", "xml:space": "xmlSpace" };
const prop = (k: string) => NAMES[k] ?? (k.startsWith("data-") ? k : k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()));

export function toReact(n: Node, key?: string | number): ReactNode {
  const props: Record<string, unknown> = { key };
  for (const [k, v] of Object.entries(n.attrs)) if (v !== undefined) props[prop(k)] = v;
  return createElement(n.tag, props, typeof n.children === "string" ? n.children : n.children.length ? n.children.map((c, i) => toReact(c, i)) : undefined);
}
