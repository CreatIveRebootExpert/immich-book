/**
 * Seitendarstellung als neutraler Knotenbaum. Der Editor macht daraus React-Elemente,
 * der Druckexport eine SVG-Zeichenkette. Beide Wege zeichnen damit zwingend dasselbe.
 */
export type Node = { tag: string; attrs: Record<string, string | number | undefined>; children: Node[] | string };
export const h = (tag: string, attrs: Node["attrs"], children: Node["children"] = []): Node => ({ tag, attrs, children });

const escape = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

export function toSvgString(n: Node): string {
  const attrs = Object.entries(n.attrs).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}="${escape(String(v))}"`).join("");
  return `<${n.tag}${attrs}>${typeof n.children === "string" ? escape(n.children) : n.children.map(toSvgString).join("")}</${n.tag}>`;
}
